const test = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { execFileSync } = require('node:child_process')
const { ffmpeg, digest } = require('../engine/media.cjs')
const { dispatch } = require('../cli.cjs'),
  catalog = require('../engine/catalog.cjs')
const { parse } = require('../engine/external.cjs')
function fixture(t) {
  const root = (process.env.ACUT_HOME = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'acut-round-')),
  ))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'Acut审片')
  fs.mkdirSync(dir)
  const project = path.join(dir, '测试.acut')
  const run = (action, args = {}) => dispatch(project, { action, ...args }, 'human')
  const submit = (args) => dispatch(project, parse('submit_review', { project, ...args }).q, 'AI')
  function make(name, duration = 4) {
    const file = path.join(root, name + '.mp4')
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=320x180:r=25:d=' + duration,
      '-preset',
      'ultrafast',
      file,
    ])
    return file
  }
  return { root, project, make, submit, run }
}
test('同版清单自动接收计时稿，缺稿、错误指纹、时间越界都不能冒充本版字幕', (t) => {
  const { root, project, make, submit, run } = fixture(t)
  const movie = make('成片'),
    second = make('新版', 5)
  const manifest = path.join(root, 'asset_usage.json'),
    align = path.join(root, 'subtitle_alignment.json')
  fs.writeFileSync(
    manifest,
    JSON.stringify({ output_sha256: digest(movie), subtitle_alignment_path: 'subtitle_alignment.json' }),
  )
  const q = { movie, requestId: 'q' }
  assert.throws(() => submit(q), /这次没带字幕稿/)
  assert(!fs.existsSync(project))
  fs.writeFileSync(
    align,
    JSON.stringify({ fps: 25, frames: 100, cues: [{ start: 2, end: 101, text: '越界' }] }),
  )
  assert.throws(() => submit(q), /时间或正文/)
  fs.writeFileSync(
    align,
    JSON.stringify({
      fps: 25,
      frames: 100,
      cues: [{ start: 2, end: 33, text: '本片文字', font: '忽略样式' }],
    }),
  )
  assert.throws(() => submit({ ...q, requestId: 'badsha', mediaSha: digest(second) }), /指纹/)
  const receipt = submit(q)
  assert.equal(receipt.subtitleCount, 1)
  assert.equal(receipt.subtitleNotice, '本片字幕 · 1 句')
  assert.equal(submit(q).subtitleCount, 1)
  assert.deepEqual(run('reviewSubtitles').rows, [{ at: 2, end: 33, text: '本片文字' }])
  assert.deepEqual(Object.keys(run('show').state.clips), ['screen'])
  const q2 = { movie: second, requestId: 'next', base: 1 }
  assert.throws(() => submit({ ...q2, manifest }), /指纹/)
  assert.equal(submit(q2).subtitleNotice, '这次没带字幕稿')
  assert.equal(run('reviewSubtitles').rows.length, 0)
  assert.equal(run('reviewSubtitles', { rev: 1 }).rows.length, 1)
})
test('旧记录的 36 条误放字幕仅供校对，原片直放，换版不复活旧稿', (t) => {
  const { project, make, submit, run } = fixture(t)
  const movie = make('原片'),
    before = digest(movie)
  submit({ movie, requestId: 'first' })
  const store = require('../engine/store.cjs'),
    db = store.open(project)
  const old = store.read(db),
    state = structuredClone(old)
  for (let i = 0; i < 36; i++) {
    const id = 'caption' + i
    state.clips[id] = { id, track: 'sub', start: i * 2, end: i * 2 + 2, text: '第' + (i + 1) + '句' }
  }
  store.save(db, 1, old, state, 'human', '旧版导入')
  db.close()
  const prior = digest(project)
  assert.equal(run('reviewSubtitles').rows.length, 36)
  assert.deepEqual(Object.keys(run('show').state.clips), ['screen'])
  assert(run('reviewStart').bare)
  assert.equal(run('reviewFrame', { rev: 1, frame: 14 }), run('reviewFrame', { rev: 2, frame: 14 }))
  assert.equal(prior, digest(project))
  assert.equal(digest(movie), before)
  submit({ movie: make('新版', 5), base: 2, requestId: 'second' })
  assert.equal(run('reviewSubtitles').rows.length, 0)
  assert.equal(run('reviewSubtitles', { rev: 2 }).rows.length, 36)
})
test('整片通过需核对未处理数，撤销与新版独立，不增加修订或伪造批注状态', (t) => {
  const { project, make, run, submit } = fixture(t)
  submit({ movie: make('首版'), requestId: 'first' })
  run('apply', { base: 1, ops: [{ op: 'annotate', id: 'a', text: '保留', frame: 8, shapes: [] }] })
  const before = digest(project),
    row = catalog.projects()[0]
  const q = { actor: '本机用户', seq: 0, rev: row.rev, identity: row.identity, approved: true }
  assert.throws(() => catalog.decide(project, q), /未处理/)
  const ok = catalog.decide(project, { ...q, confirmed: 1 })
  assert(ok.approved)
  assert.throws(() => catalog.decide(project, q), /已更新/)
  assert(!catalog.projects()[0].unread)
  const undo = catalog.decide(project, { ...q, seq: ok.seq, approved: false })
  assert(!undo.approved)
  assert(catalog.projects()[0].unread)
  assert.equal(run('annotations').counts.open, 1)
  catalog.decide(project, { ...q, seq: undo.seq, confirmed: 1 })
  assert.equal(digest(project), before)
  assert.equal(catalog.rounds(project).decisions.length, 3)
  submit({ movie: make('新版', 5), requestId: 'second', base: 2 })
  assert(!catalog.projects()[0].approval)
})
test('优先使用明确回执，字幕只供参考，未定位直接确认后保留原图与依据', (t) => {
  const { make, run, submit } = fixture(t)
  const subtitles = [{ at: 0, end: 25, text: '第一句话' }]
  submit({ movie: make('原片'), requestId: 'a', subtitles })
  const image = run('reviewFrame', { frame: 5 })
  run('apply', {
    base: 1,
    ops: ['a', 'b'].map((id) => ({
      op: 'annotate',
      id,
      frame: 5,
      text: '原文',
      images: { original: image, marked: image, thumb: image },
    })),
  })
  submit({
    movie: make('新版', 5),
    requestId: 'b',
    base: 2,
    subtitles: [{ at: 25, end: 50, text: '第一句话' }],
    replies: [{ id: 'a', frame: 12, response: '已修改' }],
  })
  const [a, b] = run('reviewList').annotations
  assert.equal(a.locatedBy, 'Agent')
  assert.equal(a.frame, 12)
  assert.equal(b.suggestedBy, '字幕')
  assert.equal(b.frame, 30)
  assert.equal(b.locatedBy, null)
  run('apply', { base: 3, ops: [{ op: 'noteStatus', id: 'b', status: 'resolved', withoutLocation: true }] })
  const resolved = run('annotations', { id: 'b' }).annotations[0]
  assert.equal(resolved.images.original, b.images.original)
  assert.match(resolved.resolution.basis, /不要求定位/)
  assert.equal(resolved.locatedBy, null)
  assert.equal(resolved.status, 'resolved')
  assert.equal(run('reviewBatch').ids.length, 0)
})
test('无字幕按原图寻找后移的镜头，重复画面不猜位置', (t) => {
  const { root, make, run, submit } = fixture(t)
  const movie = make('初版')
  submit({ movie, requestId: 'original' })
  const pic = run('reviewFrame', { frame: 33 })
  run('apply', {
    base: 1,
    ops: [
      {
        op: 'annotate',
        id: 'a',
        frame: 33,
        text: '镜头',
        images: { original: pic, marked: pic, thumb: pic },
      },
    ],
  })
  const next = path.join(root, '插入片头.mp4')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-i',
    movie,
    '-vf',
    'tpad=start_duration=1:start_mode=add',
    '-preset',
    'ultrafast',
    next,
  ])
  submit({ movie: next, requestId: 'later', base: 2 })
  const n = run('reviewList').annotations[0]
  assert.equal(n.suggestedBy, '画面')
  assert(Math.abs(n.frame - 58) <= 1)
  assert(n.approximate && !n.locatedBy)
  const block = Buffer.alloc(384).map((_, i) => i % 200)
  assert.equal(
    require('../engine/review-location.cjs').pictureAnchor(
      block,
      Buffer.concat([block, block, block]),
      2,
      25,
    ),
    null,
  )
})
