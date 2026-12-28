const { guard } = require('./media.cjs')
const { length } = require('./checks.cjs')

const rates = [24, 25, 30, 50, 60]
const sizes = {
  '16:9': [
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ],
  '9:16': [
    [1080, 1920],
    [1440, 2560],
    [2160, 3840],
  ],
  '4:3': [
    [1440, 1080],
    [1920, 1440],
    [2880, 2160],
  ],
  '3:4': [
    [1080, 1440],
    [1440, 1920],
    [2160, 2880],
  ],
}
function canvas(ratio = '16:9', width, height) {
  guard(Object.hasOwn(sizes, ratio), '请选择支持的画面比例')
  const choices = sizes[ratio]
  if (width === undefined && height === undefined) [width, height] = choices[0]
  guard(
    choices.some(([w, h]) => width === w && height === h),
    '分辨率与画面比例不匹配',
  )
  return { ratio, width, height }
}

function changeFormat(s, op) {
  guard(
    [op.ratio, op.width, op.height, op.fps].some((v) => v != null),
    '请指定画幅、分辨率或帧率',
  )
  if (op.ratio != null || op.width != null || op.height != null)
    s.canvas = canvas(op.ratio ?? s.canvas.ratio, op.width, op.height)
  const fps = op.fps ?? s.fps
  guard(rates.includes(fps), '帧率不支持')
  if (fps === s.fps) return
  const clips = Object.values(s.clips)
  guard(!clips.length || op.confirmFrom === s.fps, '更改帧率将换算时间线，请先确认原帧率')
  // Convert shared boundaries exactly once, never round individual durations.
  const convert = (n) => Math.round((n * fps) / s.fps)
  const before = length(s)
  for (const c of clips) {
    const start = convert(c.start),
      end = convert(c.end)
    guard(end > start, '片段「' + c.id + '」在 ' + fps + ' fps 下不足一帧，请先调整时长')
    c.start = start
    c.end = end
    c.offset = convert(c.offset)
  }
  for (const p of Object.values(s.plans)) p.start = convert(p.start)
  for (const n of Object.values(s.annotations)) {
    if (n.endFrame != null) n.endFrame = Math.min(convert(n.endFrame), convert(before) - 1)
    n.frame = n.frame < before ? Math.min(convert(n.frame), convert(before) - 1) : convert(n.frame)
  }
  // Retain unaccepted edits in their original timebase, including edits to deleted IDs.
  for (const offer of Object.values(s.offers)) {
    if (!offer.request) offer.sourceFps ??= s.fps
  }
  s.fps = fps
}
module.exports = { sizes, rates, canvas, changeFormat }
