const { guard } = require('./media.cjs')
const { sizes } = require('./format.cjs')
// Numeric expressions only. Evaluating a component never loads executable code.
function evaluate(spec, clip, t) {
  guard(
    Array.isArray(spec.layers) && spec.layers.length <= 24 && spec.layers.length > 0,
    '绘图需要 1 至 24 个图层',
  )
  const vars = { time: t }
  for (const [k, p] of Object.entries(spec.params || {})) {
    const v = clip.params?.[k] ?? p.default
    guard(
      /^[a-z][a-z0-9_]*$/i.test(k) &&
        k !== 'time' &&
        [p.min, p.max, v].every(Number.isFinite) &&
        p.min <= v &&
        v <= p.max,
      '组件参数超限 ' + k,
    )
    vars[k] = v
  }
  let budget = 600
  function value(x, depth = 0) {
    guard(--budget >= 0 && depth < 14, '表达式超限')
    if (Number.isFinite(x)) return x
    if (typeof x === 'string' && Object.hasOwn(vars, x)) return vars[x]
    guard(Array.isArray(x) && x.length === 3, '未知表达式 ' + x)
    const a = value(x[1], depth + 1),
      b = value(x[2], depth + 1)
    const v = { add: a + b, sub: a - b, mul: a * b, div: a / b, min: Math.min(a, b), max: Math.max(a, b) }[
      x[0]
    ]
    guard(Number.isFinite(v), '无效运算')
    return v
  }
  return spec.layers.map((l) => {
    guard(/^#[0-9a-f]{6}$/i.test(l.color), '颜色需要六位 HEX')
    const rect = [l.x, l.y, l.w, l.h].map((x) => Math.round(value(x)))
    guard(
      rect.every((v) => Math.abs(v) <= 4096),
      '绘图越界',
    )
    return [...rect, l.color]
  })
}
const time = (t) => {
  // ASS uses centiseconds. Don't round an event past its intended frame.
  const n = Math.max(0, Math.floor(t * 100 + 1e-7)),
    two = (x) => String(x).padStart(2, '0')
  return (
    Math.floor(n / 360000) +
    ':' +
    two(Math.floor(n / 6000) % 60) +
    ':' +
    two(Math.floor(n / 100) % 60) +
    '.' +
    two(n % 100)
  )
}
const plain = (text) => text.replace(/[{}\\]/g, '').replace(/\r?\n/g, '\\N')
function subtitleSheet(s, clips, from, to) {
  const [width, height] = sizes[s.canvas.ratio][0]
  const mapX = (x) => Math.round((x * width) / 1920)
  const mapY = (y) => Math.round((y * height) / 1080)
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: ' + width,
    'PlayResY: ' + height,
    'LayoutResX: ' + width,
    'LayoutResY: ' + height,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,PingFang SC,58,&H00FFFFFF,&H00FFFFFF,&H80101010,&H99000000,0,0,0,0,100,100,0,0,1,2,2,2,60,60,66,1',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ]
  const push = (layer, a, b, txt) =>
    lines.push(
      'Dialogue: ' +
        layer +
        ',' +
        time((a - from) / s.fps) +
        ',' +
        time((b - from) / s.fps) +
        ',Default,,0,0,0,,' +
        txt,
    )
  for (const c of clips) {
    const start = Math.max(from, c.start),
      end = Math.min(to, c.end)
    if (c.track === 'sub')
      push(
        1000 + (c.lane ?? 1),
        start,
        end,
        (c.lane > 1
          ? '{\\an2\\pos(' + width / 2 + ',' + Math.max(80, height - 100 - 75 * (c.lane - 1)) + ')}'
          : '') + plain(c.text),
      )
    if (c.track !== 'fx' || c.disabled) continue
    for (let i = start; i < end; i++) {
      const t = (i - c.start) / Math.max(1, c.end - c.start - 1)
      if (c.component) {
        for (const [left, top, rw, rh, color] of evaluate(s.components[c.component], c, t)) {
          const x = mapX(left),
            y = mapY(top),
            w = mapX(left + rw) - x,
            h = mapY(top + rh) - y
          if (w <= 0 || h <= 0) continue
          const bgr = color.slice(1).match(/../g).reverse().join('')
          push(
            (c.lane ?? 1) * 2 - 1,
            i,
            i + 1,
            '{\\an7\\pos(' +
              x +
              ',' +
              y +
              ')\\bord0\\shad0\\1c&H' +
              bgr +
              '&\\p1}m 0 0 l ' +
              w +
              ' 0 ' +
              w +
              ' ' +
              h +
              ' 0 ' +
              h,
          )
        }
        continue
      }
      const f = c.effect,
        p = Math.min(1, (i - c.start + 1) / Math.max(1, Math.min(s.fps * 0.36, (c.end - c.start) * 0.45))),
        ease = (1 - p) ** 3,
        d = Math.round((c.dx ?? 48) * ease)
      const size = Math.round((c.size ?? 102) * (1 + ease * (f === '缩小' ? 0.4 : f === '生长' ? -0.5 : 0)))
      const x = mapX((c.x ?? 960) + (f === '向右划动' ? -d : f === '向左露出' ? d : 0))
      const y = mapY((c.y ?? 740) + (['向上露出', '站起', '日出'].includes(f) ? d : 0))
      const alpha = Math.round(255 * (1 - p))
        .toString(16)
        .padStart(2, '0')
      const text =
        f === '打字光标'
          ? Array.from(c.text)
              .slice(0, Math.ceil(p * Array.from(c.text).length))
              .join('') + (p < 1 ? '│' : '')
          : c.text
      push(
        (c.lane ?? 1) * 2,
        i,
        i + 1,
        '{\\an5\\pos(' +
          x +
          ',' +
          y +
          ')\\fnSongti SC\\fs' +
          size +
          '\\b1\\bord2\\shad3\\1c&HCAF0FF&\\alpha&H' +
          alpha +
          '&}' +
          plain(text),
      )
    }
  }
  return lines.join('\n') + '\n'
}
module.exports = { evaluate, subtitleSheet }
