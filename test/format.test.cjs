const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { dispatch } = require('../cli.cjs')
const { ffmpeg, ffprobe, probe, digest } = require('../engine/media.cjs')
const store = require('../engine/store.cjs')
const { sizes, rates } = require('../engine/format.cjs')

function setup(t, duration = 1) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acut-formats-'))
  process.env.ACUT_HOME = tmp
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const project = path.join(tmp, 'test.acut')
  const run = (action, params = {}, by = 'human') => dispatch(project, { action, ...params }, by)
  const apply = (...ops) => run('apply', { base: run('head'), ops })
  const source = path.join(tmp, 'portrait.mp4')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=blue:s=480x854:r=25:d=' + duration,
    '-f',
    'lavfi',
    '-i',
    'sine=d=' + duration,
    '-c:v',
    'libx264',
    source,
  ])
  const add = (id, track, start, end, data = {}) => ({ op: 'add', id, data: { track, start, end, ...data } })
  run('create')
  apply(
    { op: 'asset', id: 'src', file: source },
    add('A', 'main', 0, duration * 25, { asset: 'src' }),
    { op: 'script', text: '画幅' },
    add('s', 'sub', 0, duration * 25, { text: '画幅' }),
  )
  return { project, tmp, source, run, apply, add }
}

test('四种画幅与预设、旧工程恢复、空工程帧率', (t) => {
  const { run, apply } = setup(t)
  const initial = run('show')
  assert.deepEqual(initial.state.canvas, { ratio: '16:9', width: 1920, height: 1080 })
  for (const [ratio, choices] of Object.entries(sizes)) {
    for (const [width, height] of choices) {
      const state = apply({ op: 'format', ratio, width, height }).state
      assert.deepEqual(state.canvas, { ratio, width, height })
      assert.deepEqual(state.clips, initial.state.clips)
    }
  }
  assert.throws(() => apply({ op: 'format', ratio: '16:9', width: 1080, height: 1920 }), /不匹配/)
  assert.throws(() => apply({ op: 'format', ratio: '1:1' }), /比例/)
  assert.throws(() => apply({ op: 'format', fps: 29 }), /帧率/)
  const changed = run('head')
  assert.equal(run('undo', { base: changed }).state.canvas.height, 1920)
  assert.equal(run('redo', { base: changed + 1 }).state.canvas.height, 2880)
  apply({ op: 'delete', id: 'A' }, { op: 'delete', id: 's' })
  for (const fps of rates) assert.equal(apply({ op: 'format', fps }).state.fps, fps)
})

test('换帧率同步切点、素材入点、配声与批注，保留原帧和人工锁', (t) => {
  const { run, apply, add } = setup(t, 12)
  const old = apply(
    { op: 'split', id: 'A', frame: 250, next: 'A2' },
    { op: 'plan', id: 'k', text: '画幅', effect: '生长', sound: true, start: 250 },
    add('k', 'fx', 250, 275, { text: '画幅', effect: '生长', sound: true }),
    { op: 'annotate', id: 'n', frame: 250, text: '这句上移', shapes: [] },
  )
  assert.throws(() => apply({ op: 'format', fps: 30 }), /确认/)
  assert.throws(() => apply({ op: 'format', fps: 30, confirmFrom: 24 }), /确认/)
  assert.equal(run('head'), old.rev)
  const pending = run('apply', { base: old.rev, ops: [{ op: 'edit', id: 'A2', data: { end: 299 } }] }, 'AI')
  const state = apply({ op: 'format', fps: 30, confirmFrom: 25 }).state
  assert.equal(state.clips.A.end, 300)
  for (const id of ['A2', 'k', 'k.s']) assert.equal(state.clips[id].start, 300)
  assert.equal(state.clips.A2.offset, 300)
  assert.equal(state.clips.s.end, 360)
  assert.equal(state.plans.k.start, 300)
  assert.deepEqual(state.locks, old.state.locks)
  assert.equal(state.annotations.n.frame, 300)
  assert.equal(state.annotations.n.originFrame, 250)
  assert.equal(state.annotations.n.originRev, old.rev - 1)
  assert.throws(() => apply({ op: 'accept', id: 'r' + pending.rev }), /旧帧率/)
  assert.deepEqual(run('undo', { base: run('head') }).state.clips, old.state.clips)
  apply(add('tiny', 'sub', 0, 1, { text: '短' }))
  const head = run('head')
  apply({ op: 'format', fps: 60, confirmFrom: 25 })
  apply({ op: 'edit', id: 'tiny', data: { end: 1 } })
  assert.throws(() => apply({ op: 'format', fps: 24, confirmFrom: 60, ratio: '9:16' }), /tiny.*不足一帧/)
  assert.equal(run('head'), head + 2)
  assert.equal(run('show').state.canvas.ratio, '16:9')
})

test('旧版双栏批注只读合并，允许只留标记，拒绝文字与标记都为空', (t) => {
  const { project, run, apply } = setup(t)
  const db = store.open(project)
  const shapes = [
    {
      kind: 'rect',
      points: [
        [0.1, 0.1],
        [0.2, 0.2],
      ],
    },
  ]
  const original = store.read(db)
  delete original.canvas
  original.annotations.n = {
    id: 'n',
    frame: 3,
    originRev: 2,
    originFrame: 3,
    problem: '旧问题',
    wish: '保留期望',
    status: 'open',
    shapes,
  }
  db.prepare('update versions set full=1,body=? where rev=2').run(JSON.stringify(original))
  db.close()
  const hash = digest(project)
  const note = run('annotations').annotations[0]
  assert.equal(note.text, '旧问题\n保留期望')
  assert.ok(!('problem' in note || 'wish' in note))
  assert.equal(run('show').state.canvas.width, 1920)
  assert.equal(digest(project), hash)
  assert.throws(() => apply({ op: 'annotate', id: 'n', frame: 3, text: ' \n ', shapes: [] }), /填写批注/)
  apply({ op: 'annotate', id: 'n', frame: 3, text: ' \n ', shapes })
  const mark = run('annotations').annotations[0]
  assert.equal(mark.text, '')
  assert.deepEqual(mark.shapes, shapes)
  apply({ op: 'annotate', id: 'n', frame: 3, text: '直接改这一处', shapes })
  assert.equal(run('annotations').annotations[0].text, '直接改这一处')
  assert.deepEqual(run('annotations').annotations[0].shapes, shapes)
  assert.deepEqual(run('annotations', { rev: 2 }).annotations[0], note)
})

test('四种画幅的预览、短片导出、字幕动效和进度条像素', (t) => {
  const { tmp, run, apply, source, add } = setup(t)
  const hash = digest(source)
  apply(
    { op: 'component', spec: require('../examples/chapter.json') },
    add('bar', 'fx', 0, 25, { component: '章节进度@1.0' }),
    add('key', 'fx', 0, 25, { text: '动效', effect: '生长' }),
    add('b', 'broll', 0, 10, { asset: 'src' }),
  )
  for (const [i, ratio] of Object.keys(sizes).entries()) {
    const fps = [24, 30, 50, 60][i]
    const [width, height] = sizes[ratio][i === 1 ? 2 : 0]
    apply({ op: 'format', ratio, width, height, fps, confirmFrom: run('show').state.fps })
    const proxy = probe(run('preview', { frame: 0 }).path)
    assert.equal(proxy.width / proxy.height, width / height)
    const output = path.join(tmp, i + '.mp4')
    const { media } = run('export', { output })
    assert.equal(media.width, width)
    assert.equal(media.height, height)
    const meta = JSON.parse(
      execFileSync(ffprobe, [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=nb_frames,r_frame_rate',
        '-of',
        'json',
        output,
      ]),
    ).streams[0]
    assert.equal(Number(meta.nb_frames), fps)
    assert.equal(meta.r_frame_rate, fps + '/1')
    const pixels = execFileSync(ffmpeg, [
      '-v',
      'error',
      '-ss',
      '0.5',
      '-i',
      output,
      '-frames:v',
      '1',
      '-vf',
      'scale=360:360',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    ])
    for (const [top, bottom] of [
      [0, 19],
      [210, 275],
      [300, 358],
    ]) {
      let count = 0
      for (let p = top * 1080; p < bottom * 1080; p += 3) if (pixels[p] > 120) count++
      assert.ok(count > 5, ratio + ' y=' + top + ' visible pixels=' + count)
    }
  }
  assert.equal(digest(source), hash)
})
