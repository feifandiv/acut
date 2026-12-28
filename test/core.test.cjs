const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  cp = require('node:child_process')
const { dispatch } = require('../cli.cjs'),
  { check, rules } = require('../engine/checks.cjs'),
  { ffmpeg, probe, digest } = require('../engine/media.cjs')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acut-engine-'))
process.env.ACUT_HOME = dir
function setup() {
  const file = path.join(dir, Math.random() + '.acut')
  const call = (action, data = {}, actor = 'AI') => dispatch(file, { action, ...data }, actor)
  const push = (ops, h = false) =>
    call('apply', { ops, base: call('head'), note: '测试' }, h ? 'human' : 'AI')
  call('create')
  return { push, call, file }
}
const add = (id, track, extra) => ({ op: 'add', id, data: { track, start: 0, end: 50, ...extra } })
const fx = add('key', 'fx', { text: '留白', effect: '向右划动', sound: true })
const plan = { op: 'plan', id: 'key', text: '留白', effect: '向右划动', start: 0, sound: true }
const ff = (...args) => cp.execFileSync(ffmpeg, ['-v', 'error', '-nostdin', ...args], { cwd: dir })
const media = (id, name) => ({ op: 'asset', id, file: path.join(dir, name) })
test('固定表与未落实项，缺声不能导出', () => {
  const { push, call } = setup()
  assert.equal(Object.keys(rules).length, 24)
  assert.deepEqual(rules.缩小, ['综艺开头音效', '按钮'])
  const report = push([plan, fx]).report
  assert.ok(report.issues.some((i) => i.rule === 'pair'))
  assert.equal(report.passed, 0)
  assert.throws(() => call('export'), /拦截/)
  assert.throws(() => push([{ op: 'edit', id: 'key', data: { voice: '按钮' } }]), /不允许/)
})
test('人工锁、同段候选、接受、过期版本和原子提交', () => {
  const { push, call } = setup()
  push([fx])
  push([{ op: 'edit', id: 'key', data: { end: 40 } }], true)
  const offer = push([{ op: 'edit', id: 'key', data: { end: 41 } }])
  assert.equal(offer.state.clips.key.end, 40)
  assert.ok(offer.state.offers.r4)
  assert.throws(() => push([{ op: 'unlock', id: 'key' }]), /人工/)
  assert.throws(() => call('apply', { base: 3, ops: [fx] }), /版本/)
  assert.throws(() => push([add('tmp', 'sub', { text: '甲' }), { op: 'delete', id: 'missing' }]), /删除/)
  assert.equal(call('head'), 4)
  const r = push([{ op: 'accept', id: 'r4' }], true)
  assert.equal(r.state.clips['key.s'].end, 41)
  assert.equal(call('show', { rev: 2 }).state.clips.key.end, 50)
  assert.equal(call('undo', { base: 5 }, 'human').state.clips.key.end, 40)
  assert.equal(call('redo', { base: 6 }, 'human').state.clips.key.end, 41)
  push([{ op: 'delete', id: 'key' }], true)
  assert.equal(call('show').state.clips['key.s'], undefined)
  assert.equal(push([fx]).state.clips.key, undefined)
})
test('改编号不能覆盖人工片段，其他区间可继续', () => {
  const { call, push } = setup()
  push([add('original', 'sub', { text: '亲手修过' })], true)
  const candidate = push([add('new', 'sub', { text: '冲突' })])
  assert.ok(candidate.state.offers.r3)
  assert.equal(candidate.state.clips.new, undefined)
  assert.throws(() => call('apply', { base: 2, ops: [{ op: 'delete', id: 'original' }] }), /版本已更新/)
  assert.ok(push([add('later', 'sub', { start: 50, end: 80, text: '继续' })]).state.clips.later)
  push([{ op: 'edit', id: 'original', data: { text: '手工再改' } }], true)
  assert.throws(() => push([{ op: 'accept', id: 'r3' }], true), /过期/)
})
test('整批移动不能遮盖人工片段，连续撤销停在人工版本', () => {
  const { call, push } = setup()
  push([add('fixed', 'sub', { text: '保留' })], true)
  const result = push([
    add('other', 'sub', { text: '移入', start: 55, end: 100 }),
    { op: 'edit', id: 'other', data: { start: 5 } },
  ])
  assert.ok(result.state.offers.r3)
  assert.equal(result.state.clips.other, undefined)
  push([{ op: 'reject', id: 'r3' }], true)
  push([{ op: 'script', text: '新稿' }])
  call('undo', { base: 5 })
  assert.throws(() => call('undo', { base: 6 }), /人工/)
  assert.equal(call('redo', { base: 6 }).state.script, '新稿')
})
test('保留独立定稿，人工豁免随内容失效', () => {
  const { push } = setup()
  push([{ op: 'script', text: '你好' }, add('sub', 'sub', { text: '你' })])
  const waive = { op: 'waive', code: 'sub@sub', reason: '保留方言', by: '测试' }
  assert.throws(() => push([waive]), /人工/)
  assert.ok(push([waive], true).report.issues.find((i) => i.rule === 'sub').waiver)
  assert.ok(
    !push([{ op: 'edit', id: 'sub', data: { text: '您好' } }], true).report.issues.find(
      (i) => i.rule === 'sub',
    ).waiver,
  )
})
test('快照重放、实际中止未提交写入', () => {
  const { push, call, file } = setup()
  for (let i = 0; i < 26; i++) push([{ op: 'script', text: 'v' + i }])
  const r = cp.spawnSync(process.execPath, [
    '-e',
    "const db=require('./engine/store.cjs').open(process.argv[1]);db.exec('BEGIN IMMEDIATE;DELETE FROM versions');process.kill(process.pid,'SIGKILL')",
    file,
  ])
  assert.equal(r.signal, 'SIGKILL')
  assert.equal(call('show').state.script, 'v25')
  assert.equal(call('show', { rev: 18 }).state.script, 'v16')
})
test('组件限制与版本隔离', () => {
  const { push } = setup()
  const spec = require('../examples/chapter.json')
  push([{ op: 'component', spec }])
  assert.throws(() => push([{ op: 'component', spec }]), /已存在/)
  assert.throws(
    () =>
      push([
        { op: 'component', spec: { ...spec, version: 2, layers: [{ x: ['bad', 0, 0], color: '#ffffff' }] } },
      ]),
    /运算/,
  )
  assert.throws(() => push([add('test', 'fx', { component: '章节进度@1.0', sound: true })]), /人工确认/)
})
test('六轨真实渲染、错配检测、离线与重连、分段重试', () => {
  const { push, call, file } = setup()
  ff(
    '-f',
    'lavfi',
    '-i',
    'color=blue:size=320x180:rate=25:duration=16',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=d=16',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    'video.mp4',
  )
  ff('-f', 'lavfi', '-i', 'color=red:size=320x180', '-frames:v', '1', 'red.png')
  for (const n of [500, 2000]) ff('-f', 'lavfi', '-i', 'sine=f=' + n + ':duration=16', n + '.wav')
  const original = digest(path.join(dir, 'video.mp4'))
  push([
    media('a', 'video.mp4'),
    media('pic', 'red.png'),
    media('bg', '500.wav'),
    media('test', '2000.wav'),
    { op: 'script', text: '留白' },
    plan,
  ])
  push([{ op: 'bind', asset: 'test', name: 'woosh', evidence: '合成测试音，仅测绑定' }], true)
  const snapshot = push([
    add('m', 'main', { asset: 'a', end: 400 }),
    add('b', 'broll', { asset: 'pic' }),
    add('s', 'sub', { text: '留白' }),
    add('music', 'music', { asset: 'bg' }),
    fx,
  ])
  assert.equal(snapshot.report.blocked, 0)
  snapshot.state.clips['key.s'].asset = 'bg'
  assert.ok(check(snapshot.state).issues.some((i) => i.rule === 'pair'))
  fs.renameSync(path.join(dir, 'video.mp4'), path.join(dir, 'moved.mp4'))
  assert.ok(call('show').report.offline.includes('a'))
  assert.throws(() => push([{ ...media('a', 'red.png'), relink: true }]), /内容不同/)
  push([{ ...media('a', 'moved.mp4'), relink: true }])
  const preview = call('preview', { frame: 0 })
  assert.equal(probe(preview.path).width, 768)
  assert.ok(call('preview', { frame: 0 }).reused)
  const output = path.join(dir, 'out.mp4')
  assert.throws(
    () =>
      dispatch(file, { action: 'export', output }, 'AI', (j) => {
        if (j.index === 2) throw Error('分段失败注入')
      }),
    /分段失败注入/,
  )
  assert.ok(!fs.existsSync(output))
  const result = call('export', { output })
  assert.equal(result.reused, 1)
  assert.equal(result.media.width, 1920)
  assert.equal(result.media.duration, 16)
  const rgb = ff(
    '-ss',
    '0.3',
    '-i',
    output,
    '-frames:v',
    '1',
    '-vf',
    'crop=8:8:0:0',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  )
  assert.ok(rgb[0] > 200 && rgb[2] < 30)
  const pcm = ff('-i', output, '-t', '1', '-ar', '8000', '-ac', '1', '-f', 's16le', '-')
  for (const hz of [500, 2000]) {
    let x = 0,
      y = 0
    for (let i = 0; i < 8000; i++) {
      const t = (2 * Math.PI * hz * i) / 8000
      x += pcm.readInt16LE(2 * i) * Math.cos(t)
      y += pcm.readInt16LE(2 * i) * Math.sin(t)
    }
    assert.ok(Math.hypot(x, y) / 8000 > 60)
  }
  assert.equal(original, digest(path.join(dir, 'moved.mp4')))
  assert.throws(() => call('export', { output }), /未占用/)
  push([add('top', 'broll', { lane: 2, asset: 'a', end: 25 })])
  const before = call('preview', { frame: 5 })
  const marked = push(
    [
      {
        op: 'annotate',
        id: 'note1',
        text: '复核颜色',
        frame: 5,
        shapes: [
          {
            kind: 'rect',
            points: [
              [0, 0],
              [1, 1],
            ],
          },
        ],
      },
    ],
    true,
  )
  assert.equal(marked.report.blocked, 0)
  assert.equal(call('preview', { frame: 5 }).path, before.path)
  const layered = path.join(dir, 'layered.mp4')
  call('export', { output: layered })
  const pixel = (at) =>
    ff(
      '-ss',
      at,
      '-i',
      layered,
      '-frames:v',
      '1',
      '-vf',
      'crop=8:8:0:0',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    )
  assert.ok(pixel('0.2')[2] > 200)
  assert.ok(pixel('1.5')[0] > 200)
  assert.throws(() => push([{ op: 'edit', id: 'm', data: { lane: 2 } }]), /只允许/)
})
