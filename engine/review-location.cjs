// A suggestion is a navigation aid. Only an explicit reply sets locatedBy.
const { execFileSync } = require('node:child_process')
const { ffmpeg } = require('./media.cjs')
const { lookup } = require('./subtitles.cjs')
const normalize = (s) =>
  s
    .normalize('NFKC')
    .replace(/[\s\p{P}]+/gu, '')
    .toLowerCase()
function captionAnchor(before, after, frame) {
  const index = before.findIndex((c) => c.at <= frame && frame < c.end)
  if (index === -1) return null
  const old = before[index],
    key = normalize(old.text)
  if (!key) return null
  const matches = after.flatMap((r, j) => (normalize(r.text) === key ? [j] : []))
  if (!matches.length) return null
  const contextual = matches.filter((j) =>
    [-1, 1].some(
      (d) =>
        before[index + d] &&
        after[j + d] &&
        normalize(before[index + d].text) === normalize(after[j + d].text),
    ),
  )
  const unique = matches.length === 1 && before.filter((c) => normalize(c.text) === key).length === 1
  const target =
    unique && key.length > 1 ? after[matches[0]] : contextual.length === 1 ? after[contextual[0]] : null
  if (!target) return null
  return Math.min(
    target.end - 1,
    target.at + Math.round(((frame - old.at) * (target.end - target.at)) / (old.end - old.at)),
  )
}
// Small luminance samples keep memory bounded. Repeated shots and low-detail
// frames are deliberately left unmatched. One scan serves the whole round.
const pixels = 24 * 16
function samples(file, rate) {
  const args = rate
    ? ['-vf', 'fps=' + rate + ',scale=24:16:flags=area']
    : ['-vf', 'scale=24:16:flags=area', '-frames:v', '1']
  return execFileSync(
    ffmpeg,
    ['-nostdin', '-v', 'error', '-i', file, '-an', ...args, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'],
    { maxBuffer: pixels * 7000, timeout: rate ? 18000 : 2000, stdio: ['ignore', 'pipe', 'ignore'] },
  )
}
function pictureAnchor(image, video, rate, fps) {
  if (image.length !== pixels || Math.max(...image) - Math.min(...image) < 42) return null
  let best = Infinity,
    at = 0
  const scores = []
  for (let p = 0; p + pixels <= video.length; p += pixels) {
    let diff = 0
    for (let i = 0; i < pixels; i++) diff += Math.abs(image[i] - video[p + i])
    const score = diff / pixels
    if (score < best) {
      best = score
      at = scores.length
    }
    scores.push(score)
  }
  if (best > 8 || scores.some((v, i) => Math.abs(i - at) > rate * 0.45 && v < best + 4)) return null
  return Math.round((at * fps) / rate)
}
function suggest(file, old, state) {
  const pending = Object.values(state.annotations).filter((n) => n.status !== 'resolved' && !n.locatedBy)
  if (!pending.length) return
  const before = lookup(file, old).rows,
    after = lookup(file, state).rows
  const asset = state.assets[state.reviewMovie],
    total = state.clips.screen.end
  const rate = Math.min(state.fps, 6000 / asset.duration)
  let video
  const images = new Map()
  const refs = new Map(
    require('./review.cjs')
      .query(file, old, 0, {})
      .annotations.map((n) => [n.id, n.images?.original]),
  )
  for (const n of pending) {
    const original = old.annotations[n.id]
    const textFrame = original && !original.approximate ? captionAnchor(before, after, original.frame) : null
    let target = textFrame
    if (target == null && refs.get(n.id)) {
      try {
        if (video === undefined) {
          video = null
          video = samples(asset.file, rate)
        }
        if (video) {
          const ref = refs.get(n.id)
          if (!images.has(ref)) images.set(ref, pictureAnchor(samples(ref), video, rate, state.fps))
          target = images.get(ref)
        }
      } catch {
        /* Missing or undecodable evidence must never prevent a review. */
      }
    }
    if (target == null || target < 0 || target >= total) continue
    n.suggestedBy = textFrame != null ? '字幕' : '画面'
    if (n.endFrame != null) {
      const mappedEnd = textFrame != null ? captionAnchor(before, after, original.endFrame) : null
      n.endFrame =
        mappedEnd != null && mappedEnd >= target
          ? mappedEnd
          : Math.min(total - 1, target + n.endFrame - n.frame)
    }
    n.frame = target
    n.approximate = true
  }
}
module.exports = { suggest, captionAnchor, pictureAnchor }
