const test = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { execFileSync } = require('node:child_process')
const { dispatch } = require('../cli.cjs'),
  { ffmpeg, digest } = require('../engine/media.cjs'),
  { parse } = require('../engine/external.cjs')
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acut-v1-')),
    file = path.join(dir, '审片.acut'),
    movie = path.join(dir, '素材.mp4')
  process.env.ACUT_HOME = dir
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:r=25:d=4',
    '-c:v',
    'libx264',
    movie,
  ])
  const run = (action, q = {}, user = 'human') => dispatch(file, { action, ...q }, user)
  const apply = (ops, by = 'human') => run('apply', { ops, base: run('head') }, by)
  return { dir, file, run, apply, movie }
}
const shapes = [
  {
    kind: 'rect',
    points: [
      [0.31, 0.32],
      [0.69, 0.54],
    ],
  },
  {
    kind: 'arrow',
    points: [
      [0.5, 0.54],
      [0.5, 0.68],
    ],
  },
]
test('80 条审片 · 图片留存、版本冻结、分页、打回、续处与人工确认', (t) => {
  const { dir, file, movie, run, apply } = fixture(t),
    original = digest(movie)
  run('create', { movie })
  let src = run('reviewPrepare')
  assert(src.bare)
  assert.equal(src.total, 100)
  for (const kind of ['original', 'marked']) {
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-i',
      movie,
      '-vf',
      kind === 'marked' ? 'drawbox=x=100:y=58:w=120:h=40:color=red:t=3' : 'null',
      '-frames:v',
      '80',
      path.join(dir, kind + '%d.jpg'),
    ])
  }
  const ops = Array.from({ length: 80 }, (_, i) => {
    const img = (k) =>
      'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, k + (i + 1) + '.jpg')).toString('base64')
    return {
      op: 'annotate',
      id: 'R' + (i + 1),
      frame: i,
      endFrame: i + 5,
      text: '标题移到箭头位置 ' + i,
      shapes,
      images: { original: img('original'), marked: img('marked'), thumb: img('marked') },
    }
  })
  apply(ops)
  const out = run('reviewBatch'),
    data = JSON.parse(fs.readFileSync(out.path, 'utf8')),
    manifest = digest(out.path)
  assert.equal(data.round, 1)
  assert.equal(data.total, 80)
  assert.equal(out.missing, 0)
  const paths = data.annotations.flatMap((n) => [n.images.original, n.images.marked])
  assert.equal(new Set(paths).size, 160)
  assert(paths.every((p) => fs.statSync(p).size > 200))
  assert.deepEqual(data.annotations[0].tipPx, [160, 122])
  assert(!data.annotations[0].candidates.some((c) => c.text))
  apply([{ op: 'reviewSubmit' }])
  assert.equal(run('annotations').counts.sent, 80)
  const q = parse('annotations', { project: file, offset: 70, limit: 10, status: 'sent' }).q
  const last = dispatch(file, q, 'AI')
  assert.equal(last.annotations.length, 10)
  assert.equal(last.annotations[0].id, 'R71')
  assert.throws(() => apply([{ op: 'noteStatus', id: 'R1', status: 'resolved' }], 'AI'), /只有人/)
  for (let i = 0; i < 10; i++)
    apply(
      data.annotations.slice(i * 8, (i + 1) * 8).map((n) => ({
        op: 'respond',
        response: '回执',
        id: n.id,
        frame: n.frame + 2,
        clarify: n.id === 'R80',
      })),
      'AI',
    )
  const complete = run('annotations')
  assert.deepEqual(complete.counts, { review: 79, ask: 1 })
  apply([{ op: 'noteStatus', id: 'R3', status: 'review', frame: 15 }])
  const located = run('annotations', { id: 'R3' }).annotations[0]
  assert.equal(located.frame, 15)
  assert.equal(located.images.original, data.annotations[2].images.original)
  assert.throws(() => apply([{ op: 'annotate', id: 'R3', frame: 15, text: '没有截图', shapes }]), /从审片台/)

  apply([
    { op: 'noteStatus', id: 'R1', status: 'resolved' },
    { op: 'noteStatus', id: 'R2', status: 'back', reason: '不够低' },
  ])
  assert.equal(run('annotations', { id: 'R1' }).annotations[0].originFrame, 0)
  assert.equal(run('annotations', { id: 'R2' }).annotations[0].reason, '不够低')
  assert.throws(() => apply([{ op: 'respond', id: 'R1', response: '新回复' }], 'AI'), /已经解决/)
  assert.throws(() => run('apply', { base: 1, ops: [{ op: 'reviewSubmit' }] }), /版本已更新/)
  fs.rmSync(file + '.cache', { recursive: true })
  assert.equal(digest(out.path), manifest)
  assert.equal(digest(movie), original)
  assert.equal(run('annotations').annotations[0].evidence, 'saved')
})
test('多轨工程 · 渲染实际文字、Agent 修改位置、原图与新版画面区分', (t) => {
  const { run, apply, movie, file } = fixture(t)
  run('create', {})
  apply(
    [
      { op: 'asset', id: 'a', file: movie },
      { op: 'add', id: 'clip', data: { track: 'main', asset: 'a', start: 0, end: 100 } },
      {
        op: 'add',
        id: 'text',
        data: {
          track: 'fx',
          effect: '文字渐显',
          text: '人间清醒',
          x: 960,
          y: 475,
          size: 140,
          start: 0,
          end: 100,
          sound: false,
        },
      },
    ],
    'AI',
  )
  const first = run('reviewFrame', { frame: 40 })
  const before = digest(file)
  assert(!run('reviewPrepare').bare)
  assert.equal(digest(file), before)
  apply([
    {
      op: 'annotate',
      id: 'n1',
      text: '下移',
      frame: 40,
      shapes,
      images: { original: first, marked: first, thumb: first },
    },
  ])
  const n = run('annotations').annotations[0]
  assert.equal(n.candidates.find((c) => c.id === 'text').text, '人间清醒')
  apply(
    [
      { op: 'edit', id: 'text', data: { y: 731 } },
      { op: 'respond', id: 'n1', response: '已下移' },
    ],
    'AI',
  )
  assert.notEqual(run('reviewFrame', { frame: 40 }), first)
  assert.equal(run('reviewFrame', { frame: 40, rev: 2 }), first)
  assert.equal(run('annotations').annotations[0].status, 'review')
  assert.throws(() => run('reviewReplace', { movie, base: run('head') }), /独立成片/)
})
