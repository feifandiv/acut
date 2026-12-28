const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  os = require('node:os'),
  fs = require('node:fs')
const { build } = require('../engine/feedback.cjs')
const { dispatch } = require('../cli.cjs')
const { parse } = require('../engine/external.cjs')
const { execFileSync } = require('node:child_process')
const { ffmpeg, digest } = require('../engine/media.cjs')
const note = (id, text, status = 'open', frame = 15) => ({ id, text, status, frame, shapes: [] })
test('本轮意见包 · 重复合并，未决的意见不交，已交接和历史结果不返工', () => {
  const list = [
    note('n1', '这句删掉'),
    note('n2', '这句删掉。'),
    note('n3', '历史', 'resolved'),
    note('n4', '回复', 'review'),
    note('n5', '已经交接', 'sent'),
    { ...note('n6', '旧意见', 'back'), reason: '保留原句' },
    note('music', '音乐压低一点'),
  ]
  const proof = {
    media: 'source',
    timings: [[10, 20]],
    edits: [{ id: 'S1', before: ['值得吗'], after: ['真的值得吗？'], lines: [1], from: 10, to: 20 }],
  }
  const r = build(list, proof)
  assert.equal(r.conflicts.length, 1)
  const { key, options } = r.conflicts[0]
  assert.equal(options.length, 3)
  assert.equal(r.tasks.length, 1)
  const hold = build(list, proof, {}, { [key]: { key: 'hold' } })
  assert.deepEqual(hold.ids, ['music'])
  assert.equal(hold.tokens.length, 0)
  const fixed = build(list, proof, {}, { [key]: { key: 'C:S1' } })
  assert.equal(fixed.tasks.length, 2)
  assert.equal(fixed.captions.length, 1)
  assert.deepEqual(fixed.ids.sort(), ['music', 'n1', 'n2', 'n6'])
  assert(!JSON.stringify(fixed.evidence).includes('保留原句'))
  assert.equal(build([], proof, { [fixed.tokens[0]]: true }).tasks.length, 0)
  assert.equal(build(list.slice(0, 2)).tasks.length, 1)
  assert.equal(build([note('a', '下移', undefined, 1), note('b', '下移', undefined, 2)]).tasks.length, 2)
})
test('无标记批注保留文字和原帧，交新版原子接收逐条回执与真实字幕，换版不沿用', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acut-release-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  process.env.ACUT_HOME = root
  const project = path.join(root, '审片.acut')
  const video = (i) => {
    const file = path.join(root, i + '.mp4')
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=320x180:r=25:d=' + i,
      '-c:v',
      'libx264',
      file,
    ])
    return file
  }
  const submit = (args) => {
    const q = parse('submit_review', { project, ...args }).q
    return dispatch(project, q, 'AI')
  }
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  const srt = path.join(root, '定稿.srt')
  fs.writeFileSync(srt, '1\n00:00:00,400 --> 00:00:01,000\n字幕原文。\n')
  submit({ movie: video(2), requestId: 'orig', subtitles: srt })
  const image = run('reviewFrame', { frame: 10 })
  const images = { original: image, marked: image, thumb: image }
  const op = { op: 'annotate', text: '新意见', frame: 10, shapes: [], images }
  run('apply', {
    base: 1,
    ops: [
      { ...op, id: 'a' },
      { ...op, id: 'b' },
      { ...op, id: 'c' },
    ],
  })
  const sample = run('annotations', { id: 'a' }).annotations[0]
  assert(!('tipsPx' in sample))
  const original = digest(sample.images.original)
  const moved = {
    movie: video(3),
    requestId: 'next',
    base: 2,
    subtitles: [{ at: 0, end: 25, text: '新版' }],
    replies: [
      { id: 'a', frame: 25, endFrame: 34, response: '改了字', locationReason: '片头加了 15 帧' },
      { id: 'b', clarify: true, response: '未能确定新版位置' },
    ],
  }
  assert.throws(
    () => submit({ ...moved, requestId: 'invalid', replies: [{ id: 'a', frame: 80, response: '越界' }] }),
    /有效帧/,
  )
  assert.equal(run('head'), 2)
  submit(moved)
  assert.equal(run('reviewSubtitles').rows[0].text, '新版')
  assert.equal(run('reviewSubtitles', { rev: 1 }).rows[0].text, '字幕原文。')
  const [a, b, c] = ['a', 'b', 'c'].map((id) => run('annotations', { id }).annotations[0])
  assert.equal(a.frame, 25)
  assert.equal(a.endFrame, 34)
  assert.equal(a.locatedBy, 'Agent')
  assert.equal(a.originFrame, 10)
  assert.equal(a.originRound, 1)
  assert.equal(b.status, 'ask')
  assert(b.approximate && c.approximate)
  assert.equal(digest(a.images.original), original)
  const mark = {
    kind: 'rect',
    points: [
      [0, 0],
      [0.5, 0.5],
    ],
  }
  run('apply', { base: 3, ops: [{ ...op, id: 'a', frame: 25, endFrame: 34, shapes: [mark] }] })
  const updated = run('annotations', { id: 'a' }).annotations[0]
  assert.equal(updated.status, 'review')
  assert.equal(updated.response, '改了字')
  submit({ movie: video(4), requestId: 'last', base: 4 })
  assert.equal(run('reviewSubtitles').rows.length, 0)
  assert.equal(run('reviewList').annotations.find((n) => n.id === 'a').originRound, 1)
})
