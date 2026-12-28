const { test } = require('node:test')
const assert = require('node:assert/strict'),
  os = require('node:os'),
  path = require('node:path'),
  fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { dispatch } = require('../cli.cjs'),
  catalog = require('../engine/catalog.cjs')
const { ffmpeg, digest } = require('../engine/media.cjs')
const { nextVersion, checkRelease } = require('../tools/release.cjs')

test('一次交付只递增一位；十次优化不自动升级中间位', () => {
  assert.equal(nextVersion('1.0.9'), '1.0.10')
  assert.equal(nextVersion('1.0.10'), '1.0.11')
  assert.equal(nextVersion('1.0.11', 'minor'), '1.1.0')
  assert.equal(nextVersion('1.2.8', 'major'), '2.0.0')
  assert.equal(checkRelease(), require('../engine/external.cjs').version)
})

function sample(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-103-')))
  const old = process.env.ACUT_HOME
  process.env.ACUT_HOME = home
  t.after(() => {
    if (old) process.env.ACUT_HOME = old
    else delete process.env.ACUT_HOME
    assert(home.startsWith(fs.realpathSync(os.tmpdir()) + '/acut-103-'))
    fs.rmSync(home, { recursive: true, force: true })
  })
  const movie = path.join(home, '成片.mp4')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=320x180:r=25:d=1',
    '-c:v',
    'libx264',
    movie,
  ])
  return { home, movie }
}

test('归档多份同名记录：只读发现，明确选副本，失效整批回滚，旧版和无关文件不接入', (t) => {
  const { home, movie } = sample(t)
  const group = path.join(home, '20261227项目'),
    archive = path.join(home, '2026年12月')
  const rows = ['甲', '乙'].map((name) => {
    const dir = path.join(group, name, 'Acut审片')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, '同名.acut')
    catalog.submit(file, { movie, name, requestId: name })
    fs.copyFileSync(file, path.join(dir, '陈旧.acut'))
    dispatch(
      file,
      { action: 'apply', base: 1, ops: [{ op: 'annotate', id: 'n', text: name, frame: 1, shapes: [] }] },
      'human',
    )
    const row = catalog.register(file)
    catalog.decide(file, { ...row, seq: 0, approved: true, actor: '审片人', confirmed: 1 })
    return row
  })
  fs.mkdirSync(archive)
  assert.equal(path.dirname(group), home)
  fs.renameSync(group, path.join(archive, path.basename(group)))
  const dest = (row) => path.join(archive, path.relative(home, row.file))
  const copy = path.join(archive, '副本.acut')
  fs.copyFileSync(dest(rows[0]), copy)
  fs.symlinkSync(copy, path.join(archive, '链接.acut'))
  fs.writeFileSync(path.join(archive, '无效.acut'), '无效')
  const found = catalog.discover()
  assert.equal(found.length, 3)
  assert(catalog.projects().every((r) => r.unavailable))
  assert.throws(() => catalog.relocate(found), /只能选一个/)
  const batch = rows.map((row) => found.find((c) => c.file === dest(row)))
  assert.throws(() => catalog.relocate([batch[0], { ...batch[1], rev: 1 }]), /已变化/)
  assert(catalog.projects().every((r) => r.unavailable))
  assert.equal(catalog.relocate(batch), 2)
  for (const row of catalog.projects()) {
    assert.equal(row.file, dest(rows.find((r) => r.identity === row.identity)))
    assert.equal(row.approval.approved, 1)
    assert.equal(catalog.history(row.file).length, 2)
    assert.equal(dispatch(row.file, { action: 'show' }).state.annotations.n.text, row.name)
  }
  assert.equal(catalog.discover().length, 0)
})

test('仅在指定非归档文件夹内找回；跨目录符号链接不跟随，确认前复核修订', (t) => {
  const { home, movie } = sample(t)
  const file = path.join(home, '片.acut'),
    folder = path.join(home, '指定位置'),
    other = path.join(home, '其他')
  catalog.submit(file, { movie, requestId: 'manual' })
  fs.mkdirSync(folder)
  fs.mkdirSync(other)
  const dest = path.join(folder, '改名.acut')
  assert.equal(path.dirname(file), home)
  fs.renameSync(file, dest)
  fs.symlinkSync(folder, path.join(other, '归档'))
  assert.deepEqual(catalog.discover(), [])
  assert.deepEqual(catalog.discover(other), [])
  const hits = catalog.discover(folder)
  assert.equal(hits.length, 1)
  dispatch(file, { action: 'create', name: '同名其他记录' }, 'human')
  const otherDigest = digest(file)
  assert.equal(catalog.discover(folder).length, 1)
  dispatch(
    dest,
    { action: 'apply', base: 1, ops: [{ op: 'annotate', id: 'n', text: '后来新增', frame: 1, shapes: [] }] },
    'human',
  )
  assert.throws(() => catalog.relocate(hits), /已变化/)
  assert.equal(catalog.relocate(catalog.discover(folder)), 1)
  assert.equal(catalog.projects()[0].rev, 2)
  assert.equal(digest(file), otherDigest)
})

test('同版补交：验证指纹、回读实际逐句、保留批注与审批，不换版，不重复写入', (t) => {
  const { home, movie } = sample(t),
    file = path.join(home, '校对.acut')
  const original = digest(movie)
  fs.writeFileSync(path.join(home, '成片.srt'), '1\n00:00:00,080 --> 00:00:00,400\n旧稿\n')
  const first = catalog.submit(file, { movie, requestId: 'clip', noSubtitles: true, mediaSha: original })
  assert.equal(first.subtitleCount, 0)
  assert.equal(dispatch(file, { action: 'reviewSubtitles' }, 'human').rows.length, 0)
  const before = dispatch(
    file,
    { action: 'apply', base: 1, ops: [{ op: 'annotate', id: 'n', frame: 1, text: '保留', shapes: [] }] },
    'human',
  )
  catalog.decide(file, { ...before, seq: 0, approved: true, actor: '测试', confirmed: 1 })
  const subtitles = path.join(home, '校对.srt')
  fs.writeFileSync(
    subtitles,
    '1\n00:00:00,080 --> 00:00:00,400\n问题\n\n2\n00:00:00,400 --> 00:00:00,960\n回答\n',
  )
  const request = {
    project: file,
    movie,
    requestId: 'proof',
    attachSubtitles: true,
    base: 2,
    mediaSha: original,
    subtitles,
  }
  const send = (params) =>
    catalog.submit(file, require('../engine/external.cjs').parse('submit_review', params).q)
  assert.throws(() => send({ ...request, mediaSha: '0'.repeat(64) }), /指纹/)
  assert.throws(() => send({ ...request, subtitles: undefined }), /补交/)
  const result = send(request),
    after = dispatch(file, { action: 'show' })
  assert.equal(result.identity, first.identity)
  assert.equal(result.subtitleCount, 2)
  assert.equal(result.round, first.round)
  assert.equal(after.state.cutNumber, before.state.cutNumber)
  assert.deepEqual(after.state.annotations, before.state.annotations)
  assert.deepEqual(after.state.subtitleTrack, {
    sha: original,
    rows: [
      { at: 2, end: 10, text: '问题' },
      { at: 10, end: 24, text: '回答' },
    ],
  })
  assert.equal(catalog.projects()[0].approval.approved, 1)
  assert.equal(send(request).reused, true)
  assert.throws(() => send({ ...request, base: 3, requestId: 'again' }), /已有字幕/)
  assert.equal(dispatch(file, { action: 'head' }), 3)
  assert.equal(digest(movie), original)
})
