const { guard } = require('./media.cjs')
const { length } = require('./checks.cjs')
function update(s, o, human, rev) {
  const notes = (s.annotations ??= {})
  const n = notes[o.id]
  const valid = (f) => Number.isSafeInteger(f) && f >= 0 && f < length(s)
  if (o.op === 'respond') {
    guard(n && n.status !== 'resolved', '批注不存在或已经解决')
    const frame = o.frame ?? n.frame
    guard(valid(frame), '请指定新版本中的有效帧')
    guard(o.response?.trim(), '请填写回复')
    if (n.endFrame != null) n.endFrame = Math.min(length(s) - 1, frame + (n.endFrame - n.frame))
    if (o.endFrame != null) {
      guard(valid(o.endFrame) && o.endFrame >= frame, '新版复核范围无效')
      n.endFrame = o.endFrame
    }
    const located = Number.isSafeInteger(o.frame) && !o.clarify
    if (located) delete n.suggestedBy
    Object.assign(n, {
      frame,
      locatedBy: located ? 'Agent' : null,
      locationReason: o.locationReason || '',
      status: o.clarify ? 'ask' : 'review',
      response: o.response,
      replyRev: rev,
      approximate: !located,
    })
    return
  }
  guard(human, '只有人能编辑批注与确认解决')
  if (o.op === 'annotate') {
    o.shapes ??= []
    guard(!n?.capture || o.capture, '请从审片台编辑带截图的批注，以保留原图和标记图')
    guard(valid(o.frame), '请选择有效帧')
    guard(!n || o.frame === n.frame, '修改批注时请回到原帧')
    guard(
      Array.isArray(o.shapes) &&
        o.shapes.every(
          (shape) =>
            ['rect', 'arrow', 'pen'].includes(shape.kind) &&
            Array.isArray(shape.points) &&
            shape.points.length >= 2 &&
            shape.points.every(
              (p) =>
                Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1),
            ),
        ),
      '标记坐标无效',
    )
    o.text ??= ''
    guard(typeof o.text === 'string' && (o.text.trim() || o.shapes.length), '请填写批注或添加画面标记')
    if (!o.text.trim()) o.text = ''
    if (o.endFrame != null) guard(valid(o.endFrame) && o.endFrame >= o.frame, '结束帧无效')
    const onlyMark =
      !!n &&
      !n.shapes.length &&
      o.shapes.length > 0 &&
      n.text === o.text &&
      (n.endFrame ?? n.frame) === (o.endFrame ?? o.frame)
    notes[o.id] = {
      ...(onlyMark ? n : {}),
      originRound:
        n?.originRound ??
        o.originRound ??
        n?.round ??
        Math.max(1, s.reviewCycle || 0, (s.reviewRound || 0) + 1),
      entry: n?.entry ?? (o.entry === 'compare' ? 'compare' : 'desk'),
      ...(o.endFrame != null ? { endFrame: o.endFrame } : {}),
      ...(o.capture
        ? {
            capture: o.capture,
            captureCanvas: s.canvas,
            captureFps: s.fps,
            captureRev: rev - 1,
            captureFrame: o.frame,
            captureEnd: o.endFrame ?? o.frame,
            captureLayers: require('./review.cjs').layers(s, o.frame),
          }
        : {}),
      id: o.id,
      originRev: n?.originRev ?? rev - 1,
      originFrame: n?.originFrame ?? o.frame,
      frame: o.frame,
      shapes: o.shapes,
      text: o.text,
      status: onlyMark ? n.status : 'open',
    }
    return
  }
  guard(n, '批注不存在')
  if (o.op === 'removeNote') delete notes[o.id]
  else {
    guard(['open', 'sent', 'resolved', 'back', 'review'].includes(o.status), '批注状态有误')
    if (o.status === 'back') {
      guard(o.reason?.trim(), '请填写打回理由')
      n.reason = o.reason
    }
    if (o.frame != null) {
      guard(valid(o.frame), '新版帧号无效')
      if (n.endFrame != null) n.endFrame = Math.min(length(s) - 1, o.frame + n.endFrame - n.frame)
      n.frame = o.frame
      n.locatedBy = 'human'
      n.approximate = false
      n.replyRev = rev
    }
    if (o.status === 'resolved')
      n.resolution = {
        basis: o.withoutLocation ? '用户确认已解决，不要求定位' : '用户确认解决',
        rev,
        at: new Date().toISOString(),
      }
    if (o.status === 'review') delete n.resolution
    n.status = o.status
  }
}
module.exports = { update }
