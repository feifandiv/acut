const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process'),
  { randomUUID } = require('node:crypto')
const { ffmpeg, hash, guard, probe } = require('./media.cjs')
const { list, check, length } = require('./checks.cjs')
const { subtitleSheet } = require('./scene.cjs')
const store = require('./store.cjs')
function dimensions(s, draft) {
  const { width, height } = s.canvas
  if (!draft) return [width, height]
  const scale = 768 / Math.max(width, height)
  return [Math.round(width * scale), Math.round(height * scale)]
}
const env = cp.execFileSync(ffmpeg, ['-version'], { encoding: 'utf8' }).split('\n')[0]
function execute(args, dir) {
  const r = cp.spawnSync(ffmpeg, ['-nostdin', '-hide_banner', '-v', 'error', '-y', ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 300000,
  })
  guard(r.status === 0, r.error?.message || r.stderr?.slice(-800) || '渲染已中止')
}
function segment(s, dir, from, to, draft, offline, nameOnly = false) {
  const clips = list(s).filter((c) => !c.disabled && c.start < to && c.end > from)
  const files = clips.map((c) => s.assets[c.asset]?.sha)
  const defs = clips.map((c) => s.components[c.component])
  const fps = s.fps,
    sec = (n) => (n / fps).toFixed(7),
    d = sec(to - from),
    [w, h] = dimensions(s, draft)
  const ass = subtitleSheet(s, clips, from, to)
  const key = hash([6, env, from, to, fps, w, h, clips, files, defs, ass, offline])
  const file = key + (draft ? '.mp4' : '.mkv'),
    target = path.join(dir, file)
  if (nameOnly) return file
  if (fs.existsSync(target) && fs.statSync(target).size > 0) {
    require('./cache.cjs').touch([target])
    return { path: target, reused: true }
  }
  const work = randomUUID(),
    temp = work + path.extname(file)
  const inputs = [],
    filters = [
      'color=c=black:s=' + w + 'x' + h + ':r=' + fps + ':d=' + d + '[base]',
      'anullsrc=r=48000:cl=stereo:d=' + d + '[a0]',
    ]
  let index = 0,
    base = 'base',
    audios = ['[a0]']
  for (const track of ['main', 'broll', 'music', 'sound'])
    for (const c of clips.filter((v) => v.track === track).sort((a, b) => (a.lane ?? 1) - (b.lane ?? 1))) {
      const a = s.assets[c.asset]
      if (!a || offline.includes(c.asset)) continue
      const start = Math.max(c.start, from),
        end = Math.min(c.end, to),
        n = sec(end - start),
        delay = start - from,
        offset = c.offset + start - c.start
      if (a.type === 'image') inputs.push('-loop', '1', '-framerate', String(fps))
      else inputs.push('-ss', sec(offset))
      inputs.push('-t', n, '-i', a.file)
      if (track === 'main' || track === 'broll') {
        filters.push(
          '[' +
            index +
            ':v]fps=' +
            fps +
            ',scale=' +
            w +
            ':' +
            h +
            ':force_original_aspect_ratio=increase,crop=' +
            w +
            ':' +
            h +
            ',setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.1,trim=end_frame=' +
            (end - start) +
            ',setpts=PTS-STARTPTS+' +
            delay +
            '[v' +
            index +
            ']',
        )
        filters.push(
          '[' +
            base +
            '][v' +
            index +
            "]overlay=eof_action=pass:enable='between(n," +
            delay +
            ',' +
            (end - from - 1) +
            ")'[out" +
            index +
            ']',
        )
        base = 'out' + index
      }
      if (track !== 'broll' && a.audio && offset < a.duration * fps) {
        const volume = c.volume ?? (track === 'music' ? 0.12 : 1)
        filters.push(
          '[' +
            index +
            ':a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,atrim=duration=' +
            n +
            ',volume=' +
            volume +
            ',adelay=' +
            Math.round((delay * 48000) / fps) +
            'S:all=1[a' +
            (index + 1) +
            ']',
        )
        audios.push('[a' + (index + 1) + ']')
      }
      index++
    }
  filters.push(
    audios.join('') +
      'amix=inputs=' +
      audios.length +
      ':duration=first:normalize=0,atrim=duration=' +
      d +
      '[mix]',
  )
  filters.push('[' + base + ']ass=' + work + '.ass,format=yuv420p[v]')
  const script = path.join(dir, work + '.ass')
  fs.writeFileSync(script, ass)
  try {
    execute(
      [
        ...inputs,
        '-filter_complex_threads',
        '3',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[v]',
        '-map',
        '[mix]',
        '-c:v',
        'libx264',
        '-threads',
        '5',
        '-preset',
        draft ? 'ultrafast' : 'veryfast',
        '-crf',
        draft ? '25' : '17',
        '-c:a',
        draft ? 'aac' : 'pcm_s16le',
        '-t',
        d,
        temp,
      ],
      dir,
    )
    const media = probe(path.join(dir, temp))
    guard(
      media.width === w && media.height === h && media.audio && Math.abs(media.duration - Number(d)) < 0.12,
      '片段完整性验证失败',
    )
    fs.renameSync(path.join(dir, temp), target)
  } finally {
    fs.rmSync(script, { force: true })
    fs.rmSync(path.join(dir, temp), { force: true })
  }
  require('./cache.cjs').touch([target])
  return { path: target, reused: false }
}
function render(file, q, notify = () => {}) {
  return require('./cache.cjs').use(file + '.cache', (cache) => renderCached(file, q, notify, cache))
}
function renderCached(file, q, notify, cache) {
  const db = store.open(file),
    id = q.job || randomUUID()
  try {
    const screening = q.action === 'screening',
      draft = q.action !== 'export',
      preview = q.action === 'preview',
      rev = q.rev ?? store.head(db)
    guard(draft || rev === store.head(db), '只能从当前版本正式导出')
    const s = store.read(db, rev),
      report = check(s, !draft)
    guard(draft || !report.blocked, '正式导出被拦截，仍有 ' + report.blocked + ' 项未解决')
    const frames = length(s),
      step = s.fps * (preview ? 6 : 15)
    guard(frames, '没有A-roll片段')
    if (preview) {
      const from = Math.floor((q.frame || 0) / step) * step,
        to = Math.min(frames, from + step)
      guard(Number.isSafeInteger(from) && from >= 0 && from < frames, '预览位置超出片长')
      return { ...segment(s, cache, from, to, true, report.offline), from, to, rev }
    }
    guard(
      q.output && path.isAbsolute(q.output) && /\.mp4$/i.test(q.output) && !fs.existsSync(q.output),
      '输出须为未占用的 MP4 绝对路径',
    )
    const parts = []
    function update(status, detail) {
      if (screening) {
        notify({ id, rev, status, ...detail })
        return
      }
      db.prepare('INSERT OR REPLACE INTO jobs VALUES(?,?,?,?)').run(id, rev, status, JSON.stringify(detail))
      notify({ id, rev, status, ...detail })
    }
    try {
      for (let f = 0; f < frames; f += step) {
        const status = {
          index: parts.length + 1,
          count: Math.ceil(frames / step),
          from: f,
          reused: parts.filter((x) => x.reused).length,
        }
        if (db.prepare('select status from jobs where id=?').get(id)?.status === 'paused')
          throw Error('已暂停，重新启动可复用成功片段')
        update('rendering', status)
        parts.push(segment(s, cache, f, Math.min(f + step, frames), draft && !screening, report.offline))
      }
      const join = randomUUID(),
        manifest = path.join(cache, join + '.txt'),
        partial = path.join(path.dirname(q.output), '.' + join + '.mp4')
      fs.writeFileSync(manifest, parts.map((p) => 'file ' + path.basename(p.path)).join('\n'))
      try {
        execute(
          [
            '-f',
            'concat',
            '-safe',
            '1',
            '-i',
            manifest,
            ...(screening
              ? [
                  '-vf',
                  'setpts=N/(' + s.fps + '*TB),fps=' + s.fps,
                  '-c:v',
                  'libx264',
                  '-preset',
                  'veryfast',
                  '-crf',
                  '17',
                  '-g',
                  String(s.fps),
                ]
              : ['-c:v', 'copy']),
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            '-t',
            String(frames / s.fps),
            partial,
          ],
          cache,
        )
        const media = probe(partial)
        const [width, height] = dimensions(s, draft && !screening)
        guard(media.width === width && media.height === height, '导出尺寸与工程不符')
        guard(media.audio && Math.abs(media.duration - frames / s.fps) < 0.12, '成片时长或音轨异常')
        guard(draft || !check(s, true).blocked, '源素材在导出期间发生变动')
        fs.linkSync(partial, q.output)
        const result = {
          id,
          rev,
          draft,
          output: q.output,
          media,
          environment: env,
          frames,
          segments: parts.length,
          reused: parts.filter((p) => p.reused).length,
          assets: Object.values(s.assets).map((a) => [a.id, a.sha]),
          components: s.components,
          waivers: s.waivers,
        }
        update('complete', result)
        return result
      } finally {
        fs.rmSync(partial, { force: true })
        fs.rmSync(manifest, { force: true })
      }
    } catch (e) {
      update(e.message.startsWith('已暂停') ? 'paused' : 'failed', {
        index: parts.length + 1,
        message: e.message,
      })
      throw e
    }
  } finally {
    db.close()
  }
}
function job(file, q) {
  const db = store.open(file)
  try {
    if (q.action === 'pause')
      db.prepare("update jobs set status='paused' where id=? and status='rendering'").run(q.job)
    return db
      .prepare('select * from jobs order by rowid desc limit 20')
      .all()
      .map((j) => ({ ...j, detail: JSON.parse(j.detail) }))
  } finally {
    db.close()
  }
}
const segmentName = (s, from, to, draft) => segment(s, '', from, to, draft, [], true)
module.exports = { render, job, segmentName }
