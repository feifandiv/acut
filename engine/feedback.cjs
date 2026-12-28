// Keep submitted evidence separate from the decision about what to send.
const { guard, hash } = require('./media.cjs')
const norm = (t) => t.trim().replace(/[。！!]+$/u, '')
const type = (t) => {
  if (/字幕|错字|用字|这句|原句|断句|文案|标点|文字稿/.test(t)) return 'text'
  if (/声音|配乐|音效|音乐|人声|音量/.test(t)) return 'sound'
  if (/画面|镜头|构图|转场|图片|推近|特效|亮度/.test(t)) return 'picture'
  return 'unknown'
}
function sameTarget(a, b) {
  // 同一帧的圈画没有文字意图，不能据此要求用户在两个标记或一条字幕中二选一。
  if (!a.text || !b.text) return false
  if (a.category === 'subtitle' && b.category === 'subtitle') return false
  const overlap = a.start != null && b.start != null && a.start <= b.end && b.start <= a.end
  const byLine = a.lines.some((v) => b.lines.includes(v))
  const quote = (item, other) =>
    item.edit?.before.some((text) => text.trim().length > 1 && other.text.includes(text.trim()))
  if (!a.edit && !b.edit && a.start !== b.start && !byLine) {
    const opposite = /删|去掉|移除|保留|放大|缩小|取消|恢复|不要/.test(a.text + b.text)
    if (!opposite) return false
  }
  if (!overlap && !byLine && !quote(a, b) && !quote(b, a)) return false
  if (
    a.topic !== b.topic &&
    [a.topic, b.topic].includes('sound') &&
    !/整段|整句|这段删/.test(a.text + b.text)
  )
    return false
  if (
    a.topic !== b.topic &&
    ![a.topic, b.topic].includes('unknown') &&
    !/整段|整句|这段删/.test(a.text + b.text)
  )
    return false
  if (a.topic === 'picture' && b.topic === 'picture' && !overlap) return false
  return true
}
function build(list, proof = {}, sent = {}, answers = {}) {
  const edits = proof.edits || [],
    timings = proof.timings || []
  const sources = []
  for (const n of list.filter((n) => ['open', 'back'].includes(n.status))) {
    const text = n.status === 'back' ? n.reason || n.text : n.text
    const start = n.frame,
      end = n.endFrame ?? start
    const lines = timings.flatMap(([a, b], i) =>
      a != null && start < (b ?? a + 1) && end >= a ? [i + 1] : [],
    )
    sources.push({
      key: 'N:' + n.id,
      category: n.status === 'back' ? 'return' : n.entry === 'compare' ? 'newHere' : 'note',
      id: n.id,
      start,
      end,
      text,
      lines,
      topic: type(text),
      mark: hash(n.shapes),
    })
  }
  for (const edit of edits) {
    const token = hash([proof.media, edit])
    if (sent[token]) continue
    sources.push({
      key: 'C:' + edit.id,
      category: 'subtitle',
      id: edit.id,
      edit,
      token,
      start: edit.from,
      end: edit.to == null ? edit.from : edit.to - 1,
      text: edit.before.join(' / ') + ' → ' + edit.after.map((x) => (x === '' ? '（删除）' : x)).join(' / '),
      lines: edit.lines,
      topic: 'text',
    })
  }
  const pending = [],
    groups = []
  for (const s of sources) {
    const duplicate = pending.find(
      (p) =>
        s.text &&
        p.text &&
        p.category !== 'subtitle' &&
        s.category !== 'subtitle' &&
        p.mark === s.mark &&
        norm(p.text) === norm(s.text) &&
        ((p.start === s.start && p.end === s.end) ||
          (p.topic === 'text' && p.lines.length === 1 && s.lines.length === 1 && p.lines[0] === s.lines[0])),
    )
    if (duplicate) {
      duplicate.refs.push(s)
      continue
    }
    pending.push({ ...s, refs: [s] })
  }
  for (const item of pending) {
    const matches = groups.filter((g) => g.some((other) => sameTarget(item, other)))
    if (!matches.length) {
      groups.push([item])
      continue
    }
    const [group, ...rest] = matches
    group.push(item)
    for (const branch of rest) {
      group.push(...branch)
      groups.splice(groups.indexOf(branch), 1)
    }
  }
  const conflicts = [],
    tasks = [],
    ids = [],
    tokens = [],
    captions = [],
    evidence = [],
    held = []
  for (const group of groups) {
    const key = hash(group.map((i) => [i.key, i.text, i.start, i.end]))
    const decision = answers[key]
    const all = group.flatMap((i) => i.refs)
    let choice = group[0],
      custom = ''
    if (group.length > 1) {
      const conflict = {
        key,
        options: group.map(({ key, category, text, start, lines }) => ({
          key,
          category,
          text,
          start,
          lines,
        })),
      }
      if (!decision) {
        conflicts.push(conflict)
        continue
      }
      if (decision.key === 'hold') {
        held.push(key)
        continue
      }
      if (decision.key === 'custom') {
        custom = decision.text?.trim()
        guard(custom, '请填写合并意见')
      } else {
        choice = group.find((c) => c.key === decision.key)
        guard(choice, '意见已改变，请重新核对')
      }
    }
    const selected = custom ? [] : choice.refs
    const annotationIds = all.filter((x) => !x.edit).map((x) => x.id)
    const captionLines = [...new Set(all.filter((x) => x.edit).flatMap((x) => x.lines))]
    ids.push(...annotationIds)
    tokens.push(...all.filter((x) => x.token).map((x) => x.token))
    if (!custom && choice.edit) captions.push(choice.edit)
    for (const src of all.filter((x) => !x.edit)) {
      const n = list.find((n) => n.id === src.id)
      if (selected.includes(src)) evidence.push(n)
      else
        evidence.push({
          id: n.id,
          frame: n.frame,
          images: n.images,
          originFrame: n.originFrame,
          evidence: n.evidence,
          referenceOnly: true,
        })
    }
    tasks.push({
      category: custom ? 'merged' : choice.category,
      instruction: custom || choice.text,
      ...(!custom && !choice.text ? { markOnly: true } : {}),
      frame: choice.start,
      endFrame: choice.end,
      annotationIds,
      captionLines,
      sources: all.map((x) => ({ id: x.id, category: x.category })),
      chosenByUser: group.length > 1,
    })
  }
  tasks.sort((a, b) => (a.frame ?? Infinity) - (b.frame ?? Infinity))
  return { tasks, conflicts, ids, tokens, captions, evidence, held }
}
module.exports = { build }
