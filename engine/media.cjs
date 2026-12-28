const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process'),
  crypto = require('node:crypto'),
  os = require('node:os')
function resolveFFmpeg() {
  const bundled = path.resolve(__dirname, '../../ffmpeg')
  if (path.basename(path.dirname(bundled)) === 'Resources' && fs.existsSync(bundled)) return bundled
  const specified = process.env.ACUT_FFMPEG
  if (specified) {
    if (!path.isAbsolute(specified) || !fs.statSync(specified).isFile())
      throw Error('ACUT_FFMPEG 需要可执行文件的绝对路径')
    fs.accessSync(specified, fs.constants.X_OK)
    return specified
  }
  const dirs = [
    path.join(os.homedir(), '.local/bin'),
    '/opt/homebrew/bin',
    ...(process.env.PATH || '').split(path.delimiter),
  ]
  for (const dir of dirs.filter(path.isAbsolute)) {
    const file = path.join(dir, 'ffmpeg')
    try {
      fs.accessSync(file, fs.constants.X_OK)
      if (fs.statSync(file).isFile()) return file
    } catch {
      /* Try the next location. */
    }
  }
  return 'ffmpeg'
}
const ffmpeg = resolveFFmpeg()
const ffprobe = require.resolve('@ffprobe-installer/darwin-arm64/ffprobe')
const hash = (data) => crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex')
function guard(ok, error) {
  if (!ok) throw Error(error)
}
function digest(file) {
  const fd = fs.openSync(file, 'r'),
    buf = Buffer.alloc(1024 * 1024),
    sha = crypto.createHash('sha256')
  try {
    for (let n; (n = fs.readSync(fd, buf));) sha.update(buf.subarray(0, n))
    return sha.digest('hex')
  } finally {
    fs.closeSync(fd)
  }
}
function probe(file) {
  const { streams, format } = JSON.parse(
    cp.execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      timeout: 20000,
    }),
  )
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic),
    audio = streams.find((s) => s.codec_type === 'audio')
  guard(video || audio, '不支持此素材')
  const image = !!video && /image2|_pipe/.test(format.format_name)
  const rotated =
    Math.abs(
      Number(video?.side_data_list?.find((d) => d.rotation != null)?.rotation ?? video?.tags?.rotate ?? 0),
    ) %
      180 ===
    90
  return {
    type: image ? 'image' : video ? 'video' : 'audio',
    width: rotated ? video.height : video?.width,
    height: rotated ? video.width : video?.height,
    audio: !!audio,
    duration: image ? null : Number(video?.duration || format.duration),
    rate: video?.avg_frame_rate,
  }
}
function inspect(file) {
  const real = fs.realpathSync(file),
    stat = fs.statSync(real)
  guard(stat.isFile(), '请选择媒体文件')
  return {
    file: real,
    name: path.basename(real),
    ...probe(real),
    size: stat.size,
    mtime: stat.mtimeMs,
    sha: digest(real),
  }
}
function online(a, strict = false) {
  try {
    const st = fs.statSync(a.file)
    return st.size === a.size && (strict || st.mtimeMs !== a.mtime ? digest(a.file) === a.sha : true)
  } catch {
    return false
  }
}
module.exports = { ffmpeg, ffprobe, hash, guard, probe, digest, inspect, online }
