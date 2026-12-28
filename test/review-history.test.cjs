const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  os = require('os')
const { dispatch } = require('../cli.cjs')
const { execFileSync } = require('child_process'),
  { ffmpeg, digest } = require('../engine/media.cjs')
test('审阅修订只追加批注，拒绝跨 Agent 操作、旧基线及非人工调用', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'review-history-'))
  process.env.ACUT_HOME = home
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  const movie = path.join(home, 'clip.mp4'),
    file = path.join(home, 'history.acut')
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=25:d=1', movie])
  const original = digest(movie)
  const run = (action, params = {}, by = 'human') => dispatch(file, { action, ...params }, by)
  const apply = (op, name) => run('apply', { base: run('head'), note: '审阅 · ' + name, ops: [op] })
  const restore = (step, forward = false) => run('reviewRestore', { base: run('head'), step, forward })
  const initial = run('create', { movie })
  const note = { op: 'annotate', id: 'x', frame: 5, endFrame: 10, text: '调整字幕', shapes: [] }
  apply(note, '新增批注')
  apply({ ...note, endFrame: 15, text: '标题下移' }, '编辑')
  apply({ op: 'reviewSubmit' }, '交接')
  apply({ op: 'removeNote', id: 'x' }, '删除')
  assert.equal(restore(5).state.annotations.x.status, 'sent')
  assert.equal(restore(4).state.annotations.x.status, 'open')
  assert.equal(restore(3).state.annotations.x.endFrame, 10)
  assert.deepEqual(restore(2).state.annotations, {})
  assert.equal(restore(2, true).state.annotations.x.text, '调整字幕')
  assert.equal(restore(3, true).state.annotations.x.text, '标题下移')
  const r = restore(4, true)
  assert.equal(r.state.reviewRound, 1)
  assert.deepEqual(r.state.clips, initial.state.clips)
  assert.deepEqual(r.state.assets, initial.state.assets)
  assert.equal(r.history[0].note, '前进 · 交接')
  assert.equal(r.history[4].note, '撤回 · 编辑')
  assert.throws(() => run('reviewRestore', { base: run('head'), step: 4 }, 'AI'), /审阅步骤/)
  const base = run('head')
  run('apply', { base, ops: [{ op: 'respond', id: 'x', frame: 7, response: '已移动' }] }, 'AI')
  assert.throws(() => run('reviewRestore', { base, step: 4 }), /版本已更新/)
  assert.throws(() => restore(4), /外部/)
  assert.equal(run('annotations').annotations[0].frame, 7)
  assert.equal(digest(movie), original)
})
