const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process')
const usage = require('./cache.cjs')
const { randomUUID } = require('node:crypto'),
  { pathToFileURL } = require('node:url')
const { ffmpeg, ffprobe, probe, hash, online, guard } = require('./media.cjs')
const url = (file) => pathToFileURL(file).href
const exists = (file) => fs.existsSync(file) && fs.statSync(file).size > 0
const fps = (rate) => {
  const [n, d] = String(rate).split('/').map(Number)
  return n / d
}
function location(a, rate, total, cache = usage.playbackRoot()) {
  const id = hash(['acut-v2', a.sha, rate, total])
  const dest = path.join(cache, id + '.mp4')
  return { id, dest, small: dest + '.start.mp4', strip: dest + '.jpg', cache }
}
// Check the actual MP4 video timing table rather than trusting the average rate of a VFR track.
function constant(file, count) {
  const fd = fs.openSync(file, 'r')
  try {
    const read = (pos, len) => {
      const b = Buffer.alloc(len)
      guard(fs.readSync(fd, b, 0, len, pos) === len, '视频头不完整')
      return b
    }
    function boxes(start, end, type) {
      const result = []
      for (let p = start; p + 8 <= end;) {
        const h = read(p, 8),
          size = h.readUInt32BE(),
          n = size === 1 ? Number(read(p + 8, 8).readBigUInt64BE()) : size || end - p
        if (n < 8 || p + n > end) break
        if (h.toString('ascii', 4) === type) result.push([p + (size === 1 ? 16 : 8), p + n])
        p += n
      }
      return result
    }
    const first = (parent, key) => boxes(...parent, key)[0]
    const moov = first([0, fs.fstatSync(fd).size], 'moov')
    for (const track of boxes(...moov, 'trak')) {
      const mdia = first(track, 'mdia'),
        hdlr = first(mdia, 'hdlr')
      if (read(hdlr[0] + 8, 4).toString() !== 'vide') continue
      const stts = first(first(first(mdia, 'minf'), 'stbl'), 'stts')
      const b = read(stts[0], 16)
      return b.readUInt32BE(4) === 1 && b.readUInt32BE(8) === count && b.readUInt32BE(12) > 0
    }
  } catch {
    return false
  } finally {
    fs.closeSync(fd)
  }
  return false
}
function canPlay(a, rate, total) {
  if (fps(a.rate) !== rate) return false
  const { streams, format } = JSON.parse(
    cp.execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', a.file], {
      timeout: 15000,
    }),
  )
  const v = streams.find((v) => v.codec_type === 'video' && !v.disposition?.attached_pic),
    audio = streams.find((s) => s.codec_type === 'audio')
  return (
    /mov|mp4/.test(format.format_name) &&
    v &&
    ['h264', 'hevc', 'av1', 'vp9'].includes(v.codec_name) &&
    (!audio || ['aac', 'mp3', 'opus', 'alac'].includes(audio.codec_name)) &&
    fps(v.r_frame_rate) === rate &&
    +v.nb_frames === total &&
    Math.abs(+v.start_time) < 0.0001 &&
    Math.abs(+format.start_time) < 0.0001 &&
    constant(a.file, total)
  )
}
function info(s, force, dir) {
  const a = s.assets[s.reviewMovie],
    rate = s.fps,
    total = s.clips.screen.end
  guard(online(a), '源视频已离线或内容已变更，请从列表重新定位。')
  const files = location(a, rate, total, dir)
  const direct = !force && !exists(files.dest) && canPlay(a, rate, total)
  return { ...files, a, rate, total, direct }
}
function describe(item, partial = false) {
  const { a, rate, total, strip, dest, id, direct, small } = item
  usage.touch([strip, partial ? small : dest])
  return {
    id,
    bare: true,
    total,
    direct,
    url: url(direct ? a.file : partial ? small : dest),
    available: partial ? Math.min(rate * 5, total) : total,
    strip: exists(strip) ? url(strip) : null,
    partial,
  }
}
function args(item, frames) {
  const { rate, a } = item
  return [
    '-i',
    a.file,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    'fps=' +
      rate +
      ',scale=min(1920\\,iw):min(1920\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,tpad=stop_mode=clone:stop_duration=0.2',
    '-c:v',
    'libx264',
    '-crf',
    '17',
    '-preset',
    'veryfast',
    '-threads',
    '4',
    '-g',
    String(rate),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-t',
    String(frames / rate),
    '-movflags',
    '+faststart',
  ]
}
function publish(tmp, output, a, frames, rate) {
  guard(online(a), '源文件在准备期间发生变化')
  if (frames) {
    const p = probe(tmp)
    guard(p.width && Math.abs(p.duration - frames / rate) < 0.12, '审片代理校验失败')
  }
  try {
    fs.linkSync(tmp, output)
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
}
function start(s, force = false) {
  return usage.use(usage.playbackRoot(), (dir) => startItem(info(s, force, dir)))
}
function startItem(item) {
  if (item.direct || exists(item.dest)) return describe(item)
  const n = Math.min(item.total, item.rate * 5),
    dest = n === item.total ? item.dest : item.small
  if (!exists(dest)) {
    const tmp = path.join(item.cache, randomUUID() + '.mp4')
    try {
      cp.execFileSync(ffmpeg, ['-nostdin', '-v', 'error', ...args(item, n), tmp], { timeout: 60000 })
      publish(tmp, dest, item.a, n, item.rate)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }
  return describe(item, !exists(item.dest))
}
function execute(args, report) {
  return new Promise((resolve, reject) => {
    const process = cp.spawn(
      ffmpeg,
      ['-nostdin', '-v', 'error', '-progress', 'pipe:1', '-nostats', ...args],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    )
    let error = '',
      pending = ''
    process.stderr.on('data', (d) => (error = (error + d).slice(-600)))
    process.stdout.on('data', (chunk) => {
      const lines = (pending + chunk).split('\n')
      pending = lines.pop()
      for (const line of lines) if (line.startsWith('frame=')) report(Number(line.split('=')[1]))
    })
    process.on('error', reject)
    process.on('close', (code) => (code === 0 ? resolve() : reject(Error(error || '媒体准备中断'))))
  })
}
function warm(s, force, notify) {
  return usage.use(usage.playbackRoot(), (dir) => warmItem(info(s, force, dir), notify))
}
async function warmItem(item, notify) {
  const { dest, strip, a, rate, total, direct, cache } = item
  if (!direct && !exists(dest)) {
    const tmp = path.join(cache, randomUUID() + '.mp4'),
      began = Date.now()
    try {
      await execute([...args(item, total), tmp], (frame) => {
        const done = Math.min(total, frame)
        notify({
          kind: 'proxy',
          done,
          total,
          eta: done ? Math.ceil(((Date.now() - began) * (total - done)) / done / 1000) : null,
        })
      })
      publish(tmp, dest, a, total, rate)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
    notify({ kind: 'playable', result: describe(item) })
  }
  if (!exists(strip)) {
    const tmp = path.join(cache, randomUUID() + '.jpg')
    try {
      // Sample by seeking. Decoding an entire long film to draw 18 thumbnails blocked opening in the original implementation.
      const from = direct ? a.file : dest
      const inputs = [],
        filters = []
      for (let i = 0; i < 18; i++) {
        inputs.push('-ss', String(Math.floor(((total - 1) * i) / 18) / rate), '-threads', '1', '-i', from)
        filters.push(
          '[' +
            i +
            ':v:0]trim=end_frame=1,setpts=PTS-STARTPTS,scale=160:90:force_original_aspect_ratio=increase,crop=160:90,setsar=1[p' +
            i +
            ']',
        )
      }
      filters.push(Array.from({ length: 18 }, (_, i) => '[p' + i + ']').join('') + 'hstack=inputs=18[out]')
      await execute(
        [
          ...inputs,
          '-filter_complex_threads',
          '2',
          '-filter_complex',
          filters.join(';'),
          '-map',
          '[out]',
          '-frames:v',
          '1',
          '-q:v',
          '4',
          tmp,
        ],
        () => {},
      )
      publish(tmp, strip, a)
    } catch (e) {
      notify({ kind: 'warning', message: '缩略图暂时不可用，仍可审片。' })
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }
  return describe(item)
}
module.exports = { start, warm, location, canPlay }
