const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os')
const { execFileSync } = require('node:child_process'),
  { dispatch } = require('../cli.cjs'),
  catalog = require('../engine/catalog.cjs'),
  { ffmpeg, digest } = require('../engine/media.cjs')
function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-rounds-')))
  process.env.ACUT_HOME = root
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const video = (name, rate) => {
    let file = path.join(root, name + '.mp4')
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=480x270:r=' + rate + ':d=8',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      file,
    ])
    return file
  }
  const project = path.join(root, '测试.acut')
  const run = (action, q = {}, notify = () => {}) => dispatch(project, { action, ...q }, 'human', notify)
  return { root, project, run, video }
}
test('交审状态、按轮汇总、只读记录和独立恢复', (t) => {
  const { root, project, run, video } = setup(t)
  const movie = video('原片', 25)
  const delivery = run('submit_review', { movie, requestId: 'one' })
  assert.equal(delivery.message, '已交审 1 条，请到审片列表打开『测试』 · 这次没带字幕稿')
  const row = catalog.projects()[0]
  assert(row.unread && row.submittedAt)
  catalog.opened(project, 1)
  assert(!catalog.projects()[0].unread)
  const apply = (op) => run('apply', { base: run('head'), ops: [op] })
  apply({ op: 'annotate', id: 'a', frame: 2, text: '第一条', shapes: [] })
  apply({ op: 'annotate', id: 'b', frame: 4, text: '第二条', shapes: [] })
  assert.equal(catalog.rounds(project).rounds.length, 1)
  assert.equal(catalog.rounds(project).rounds[0].end, null)
  apply({ op: 'reviewSubmit' })
  assert(catalog.rounds(project).rounds[0].end)
  const v2 = run('submit_review', { movie: video('第二版', 30), base: 4, requestId: 'two' })
  assert.equal(v2.rev, 5)
  assert.equal(catalog.projects().length, 1)
  assert(catalog.projects()[0].unread)
  apply({ op: 'noteStatus', id: 'a', status: 'resolved' })
  const r = catalog.rounds(project)
  assert.equal(r.rounds.length, 2)
  assert.deepEqual(
    r.rounds.map((v) => [v.round, v.total, v.cut, v.solved]),
    [
      [2, 2, 2, 1],
      [1, 2, 1, 0],
    ],
  )
  assert.equal(r.items.length, 6)
  const before = digest(project),
    copy = path.join(root, '历史.acut')
  catalog.recover(project, 2, copy)
  assert.equal(dispatch(copy, { action: 'annotations' }).total, 1)
  assert.throws(() => catalog.recover(project, 3, copy), /已存在/)
  assert.equal(digest(project), before)
})
test('原片首帧先行，不同工程同源共享缓存，不一致帧率先用首段并提供真实进度', async (t) => {
  const { root, project, run, video } = setup(t)
  const movie = video('固定帧率', 25)
  run('create', { movie })
  const fast = run('reviewStart')
  assert(fast.direct && !fast.partial && !fast.strip)
  const done = await run('reviewWarm')
  assert(done.strip)
  const other = path.join(root, '另一份.acut')
  dispatch(other, { action: 'create', movie }, 'human')
  assert.equal(dispatch(other, { action: 'reviewStart' }, 'human').strip, done.strip)
  const changed = video('非整数帧率', '30000/1001')
  run('reviewReplace', { base: 1, movie: changed })
  const partial = run('reviewStart')
  assert(!partial.direct && partial.partial && partial.available === 150)
  const before = run('reviewFrame', { frame: 12 })
  assert.throws(() => run('reviewFrame', { frame: 180 }), /准备/)
  const progress = []
  const ready = await run('reviewWarm', {}, (j) => progress.push(j))
  assert(ready.strip && !ready.partial && !ready.direct)
  assert(progress.some((p) => p.kind === 'proxy' && p.done > 0 && p.eta != null))
  assert(progress.some((p) => p.kind === 'playable'))
  assert.equal(run('reviewStart').url, ready.url)
  assert(run('reviewFrame', { frame: 180 }).startsWith('data:image/jpeg'))
  assert(before.length > 1000)
  assert.notEqual(ready.id, fast.id)
  assert(!fs.existsSync(project + '.cache'))
})
test('批量提交汇总实际成功数，重试不重复建工程', (t) => {
  const { root, project, run, video } = setup(t)
  const movie = video('同批视频', 25)
  const q = {
    requestId: 'one',
    movie,
    also: [
      { requestId: 'two', movie, project: path.join(root, '另一条.acut') },
      { requestId: 'three', project: path.join(root, '第三条.acut'), movie: path.join(root, '还没有.mp4') },
    ],
  }
  const r = run('submit_review', q)
  assert.equal(r.count, 2)
  assert.equal(r.total, 3)
  assert.equal(r.failed.length, 1)
  assert.match(r.message, /已交审 2 条，请到审片列表打开『测试』、『另一条』/)
  assert(run('submit_review', q).results.every((v) => v.reused))
  assert.equal(catalog.projects().length, 2)
})
