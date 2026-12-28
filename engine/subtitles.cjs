const fs = require('node:fs'),
  path = require('node:path')
const { guard } = require('./media.cjs')
const { length } = require('./checks.cjs')
function parse(raw, fps) {
  const cues = []
  for (const block of raw
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split(/\n[ \t]*\n/)) {
    const lines = block.split('\n'),
      i = lines.findIndex((l) => l.includes('-->'))
    if (i < 0) continue
    const time = (t) => {
      const m = t.trim().match(/^(?:(\d+):)?(\d\d):(\d\d)[.,](\d{1,3})/)
      guard(m, '字幕时间无效')
      return Math.round(
        (Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number('0.' + m[4])) * fps,
      )
    }
    const [at, end] = lines[i].split('-->').map(time)
    const text = lines
      .slice(i + 1)
      .filter((l) => l.length)
      .join(' ')
    if (text.trim()) cues.push({ at, end, text })
  }
  return cues
}
function validate(cues, s) {
  guard(Array.isArray(cues) && cues.length > 0, '没有有效的带时间字幕')
  const total = length(s)
  return cues.map(({ text, at, end }, i) => {
    guard(
      typeof text === 'string' &&
        text.trim() &&
        Number.isSafeInteger(at) &&
        Number.isSafeInteger(end) &&
        at >= 0 &&
        end > at &&
        at < total &&
        end <= total &&
        (!i || cues[i - 1].at <= at),
      '第 ' + (i + 1) + ' 句时间或正文与本片不匹配',
    )
    return { at, end: Math.min(end, total), text: text.replace(/\r?\n/g, ' ') }
  })
}
function fromAlignment(file, media) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  const cues = raw.cues || raw
  guard(Array.isArray(cues) && cues.length, '这次没带字幕稿，字幕时间文件中没有有效句子')
  const fps = media.rate
    .split('/')
    .map(Number)
    .reduce((n, d) => n / d)
  const clock = [...require('./format.cjs').rates].sort((a, b) => Math.abs(a - fps) - Math.abs(b - fps))[0]
  if (raw.fps != null) guard(Math.abs(raw.fps - clock) < 0.1, '字幕帧率与本版成片不同')
  if (raw.frames != null)
    guard(Math.abs(raw.frames - Math.round(media.duration * clock)) <= 1, '字幕总帧数与本版成片不同')
  if (raw.output_sha256) guard(raw.output_sha256 === media.sha, '字幕所属成片指纹不一致')
  return cues.map((c) => ({ text: c.text, at: c.start ?? c.at, end: c.end }))
}
function delivery(file, media, q = {}) {
  const base = path.dirname(file)
  const input =
    typeof q.subtitles === 'string' && /\.json$/i.test(q.subtitles)
      ? fromAlignment(q.subtitles, media)
      : q.subtitles
  if (q.mediaSha) guard(media.sha === q.mediaSha, '字幕对应的成片指纹不一致')
  if (input && !q.manifest) return input
  const paths = q.manifest
    ? [q.manifest]
    : [path.join(base, 'asset_usage.json'), path.join(path.dirname(media.file), 'asset_usage.json')]
  if (!q.manifest && path.basename(base) === 'Acut审片') paths.push(path.resolve(base, '../asset_usage.json'))
  if (!q.manifest && path.basename(path.dirname(media.file)) === '成片')
    paths.push(path.resolve(path.dirname(media.file), '../../asset_usage.json'))
  for (const filename of new Set(paths)) {
    if (!fs.existsSync(filename)) {
      if (q.manifest === filename) throw Error('交审清单不存在')
      continue
    }
    let manifest
    try {
      manifest = JSON.parse(fs.readFileSync(filename, 'utf8'))
    } catch {
      if (filename === q.manifest) throw Error('无法读取交审清单，请检查文件')
      continue
    }
    if (manifest.output_sha256 !== media.sha) {
      if (q.manifest === filename) throw Error('清单与成片指纹不一致')
      continue
    }
    if (input) return input
    const alignment = manifest.subtitle_alignment_path
    const text = manifest.subtitles_path
    if (alignment) {
      const location = path.resolve(path.dirname(filename), alignment)
      guard(fs.existsSync(location), '这次没带字幕稿，清单所列的字幕时间文件不存在')
      return fromAlignment(location, media)
    }
    if (text && /\.(srt|vtt)$/i.test(text)) return path.resolve(path.dirname(filename), text)
    if (text) throw Error('这次没带字幕稿，请补充字幕正文和起止帧')
  }
  return undefined
}
function read(source, s) {
  const cues = typeof source === 'string' ? parse(fs.readFileSync(source, 'utf8'), s.fps) : source
  return validate(cues, s)
}
function lookup(file, s) {
  const movie = s.assets[s.reviewMovie]
  const native = Object.values(s.clips)
    .filter((c) => c.track === 'sub' && !c.disabled && c.text)
    .sort((a, b) => a.start - b.start)
  if (native.length)
    return {
      rows: native.map((c) => ({ text: c.text.replace(/\r?\n/g, ' '), at: c.start, end: c.end })),
      origin: '工程字幕',
    }
  if (!movie) return { rows: [] }
  if (s.subtitleTrack?.sha === movie.sha) return { rows: s.subtitleTrack.rows, origin: '随成片交审' }
  if (s.noSubtitleSha === movie.sha) return { rows: [] }
  try {
    const source = delivery(file, movie)
    if (source) return { rows: read(source, s), origin: '本版字幕时间稿' }
  } catch (e) {
    return { rows: [], warning: e.message }
  }
  // Match only the active video's exact sidecar or an explicit delivery manifest with this media digest.
  const base = path.dirname(file)
  const locations = [
    path.join(base, '交审记录.json'),
    path.join(path.dirname(movie.file), '..', '交审记录.json'),
  ]
  for (const record of new Set(locations)) {
    if (!fs.existsSync(record)) continue
    try {
      const data = JSON.parse(fs.readFileSync(record, 'utf8'))
      const hits = data.versions.filter((v) => v.sha === movie.sha && v.original)
      const versions = new Set(
        hits.map((v) => path.basename(v.original).match(/_(v\d+(?:\.\d+)?)\.[^.]+$/i)?.[1]).filter(Boolean),
      )
      if (versions.size !== 1 || !/^\w[\w-]*$/.test(data.work)) continue
      const version = [...versions][0]
      const parent = path.resolve(path.dirname(record), '..', '..')
      if (!/^v\d+(?:\.\d+)?$/i.test(path.basename(path.dirname(path.dirname(record))))) continue
      const source = path.join(parent, version, data.work + '.srt')
      if (fs.existsSync(source))
        return { rows: read(source, s), origin: version + ' / ' + path.basename(source) }
    } catch {}
  }
  const stem = path.join(path.dirname(movie.file), path.parse(movie.file).name)
  for (const ext of ['.srt', '.vtt']) {
    const source = stem + ext
    if (fs.existsSync(source))
      try {
        return { rows: read(source, s), origin: path.basename(source) }
      } catch {}
  }
  return { rows: [] }
}
function assign(state, request, revision) {
  const media = state.assets[state.reviewMovie]
  state.noSubtitleSha = request.noSubtitles ? media.sha : null
  const source = request.noSubtitles ? undefined : delivery(request.movie, media, request)
  state.subtitleTrack = null
  const rows = source ? read(source, state) : lookup(request.movie, state).rows
  if (rows.length) state.subtitleTrack = { sha: media.sha, rows }
  const seen = new Set()
  for (const item of request.replies || []) {
    guard(!seen.has(item.id), '批注回执编号重复')
    seen.add(item.id)
    guard(item.clarify || Number.isSafeInteger(item.frame), '请提供复核帧号，无法定位时用 clarify 说明')
    require('./annotations.cjs').update(state, { ...item, op: 'respond' }, false, revision)
  }
}
module.exports = { lookup, parse, assign, delivery }
