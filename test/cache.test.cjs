const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { execFileSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')
const { fileURLToPath } = require('node:url')
const { EventEmitter } = require('node:events')
const { dispatch } = require('../cli.cjs'),
  { digest, ffmpeg } = require('../engine/media.cjs')
const cache = require('../engine/cache.cjs')
const day = 86400000
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-safe-cache-')))
  const original = process.env.ACUT_HOME
  process.env.ACUT_HOME = root
  t.after(() => {
    if (original) process.env.ACUT_HOME = original
    else delete process.env.ACUT_HOME
    assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()))
    assert(path.basename(root).startsWith('acut-safe-cache-'))
    fs.rmSync(root, { recursive: true, force: true })
  })
  const movie = path.join(root, '原始成片.mp4'),
    project = path.join(root, '测试.acut')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:s=320x180:r=25:d=1',
    '-c:v',
    'libx264',
    movie,
  ])
  const run = (action, options = {}) => dispatch(project, { action, ...options }, 'human')
  run('submit_review', { movie, requestId: 'cache-only' })
  const preview = project + '.cache'
  return { root, movie, project, preview, run }
}
test('只清可重建内容：分组占用，保护原片、报告、证据、复用素材、软硬链接及占用中的文件', (t) => {
  const { movie, project, preview, run } = fixture(t)
  const clip = run('preview', { frame: 0 }).path
  const shared = fileURLToPath(run('reviewStart', { force: true }).url)
  const directory = path.dirname(shared)
  const evidence = project + '.review'
  fs.mkdirSync(evidence, { recursive: true })
  const unknown = [
    path.join(directory, 'a'.repeat(64) + '.mp4'),
    path.join(evidence, 'original.jpg'),
    path.join(preview, '审片报告.html'),
    path.join(preview, '用户成片.mp4'),
  ]
  for (const file of unknown) fs.writeFileSync(file, '不可删除')
  fs.symlinkSync(movie, path.join(preview, 'd'.repeat(64) + '.mp4'))
  fs.linkSync(movie, path.join(directory, 'b'.repeat(64) + '.mp4'))
  const original = digest(movie)
  const items = cache.maintenance()
  assert.equal(items.days, 30)
  assert.equal(items.total, fs.statSync(clip).size + fs.statSync(shared).size)
  const clear = () => cache.maintenance({ mode: 'clear', project, expectedDir: preview })
  assert.equal(cache.use(preview, clear).skipped, 1)
  assert.equal(cache.maintenance({ mode: 'clear', expectedDir: directory, active: [shared] }).skipped, 1)
  assert.throws(() => cache.maintenance({ mode: 'clear', project, expectedDir: evidence }), /位置已变化/)
  assert.throws(
    () => cache.maintenance({ mode: 'clear', project: movie, expectedDir: preview }),
    /位置已变化/,
  )
  assert.equal(clear().removed, 1)
  assert(!fs.existsSync(clip))
  assert(fs.existsSync(shared))
  run('apply', { base: 1, ops: [{ op: 'asset', id: 'reference', file: shared }] })
  assert.equal(cache.maintenance({ mode: 'clear', expectedDir: directory }).removed, 0)
  assert(fs.existsSync(shared))
  assert.equal(digest(movie), original)
  for (const file of unknown) assert(fs.existsSync(file))
  assert.equal(run('preview', { frame: 0 }).reused, false)
})
test('旧版缓存首次识别不清理，超过期限才回收，已使用、替换文件与从不清理均保留', (t) => {
  const { root, run } = fixture(t)
  const clip = run('preview', { frame: 0 }).path
  const shared = fileURLToPath(run('reviewStart', { force: true }).url)
  const db = new DatabaseSync(path.join(root, 'cache-usage.sqlite'))
  db.exec('DELETE FROM usage; DELETE FROM viewed')
  db.close()
  fs.utimesSync(clip, 0, 0)
  fs.utimesSync(shared, 0, 0)
  const start = Date.now() - 20 * day
  const expire = (now) => cache.maintenance({ mode: 'expire', now })
  assert.equal(expire(start).removed, 0)
  assert.equal(expire(start).shared.count, 1)
  assert.equal(expire(start).previews[0].count, 1)
  cache.setDays(30)
  assert.equal(expire(start + 30 * day).removed, 0)
  cache.setDays(0)
  assert.equal(expire(start + 400 * day).removed, 0)
  for (const n of [-1, 7, 90, 16]) assert.throws(() => cache.setDays(n), /周期/)
  cache.setDays(15)
  cache.touch([shared])
  const result = expire(Date.now())
  assert.equal(result.removed, 1)
  assert(!fs.existsSync(clip))
  assert(fs.existsSync(shared))
  fs.writeFileSync(shared, '已被手动替换，不再是缓存')
  assert.equal(expire(Date.now() + 99 * day).removed, 0)
  assert(fs.existsSync(shared))
})
test('自定义播放缓存只使用专属子目录，拒绝他人目录、证据目录以及链接替换', (t) => {
  const { root, run, project } = fixture(t)
  const old = fileURLToPath(run('reviewStart', { force: true }).url)
  const custom = path.join(root, '自选目录'),
    folder = path.join(custom, 'Acut-Playback'),
    other = path.join(root, '其他文件')
  for (const d of [custom, other, project + '.review']) fs.mkdirSync(d, { recursive: true })
  fs.mkdirSync(path.join(other, 'Acut-Playback'))
  assert.throws(() => cache.selectFolder(other), /不可用/)
  assert.throws(() => cache.selectFolder(project + '.review'), /普通文件夹/)
  cache.selectFolder(custom)
  assert.equal(cache.playbackRoot(), folder)
  const generated = fileURLToPath(run('reviewStart', { force: true }).url)
  assert.equal(path.dirname(generated), folder)
  const bytes = fs.statSync(generated).size
  assert.equal(cache.maintenance().shared.bytes, bytes)
  const result = cache.maintenance({ mode: 'clear', expectedDir: folder })
  assert.equal(result.freed, bytes)
  assert.equal(result.total, 0)
  assert(fs.existsSync(old))
  assert.equal(fs.realpathSync(folder), path.join(root, '自选目录', 'Acut-Playback'))
  fs.renameSync(folder, path.join(custom, '旧目录'))
  fs.symlinkSync(other, folder)
  assert.throws(() => cache.playbackRoot(), /不安全/)
  assert(cache.maintenance().shared.error)
  cache.selectFolder(null)
  assert.equal(cache.playbackRoot(), path.dirname(old))
})
test('旧清理档位只向更长保留期迁移，新的选择可以覆盖', (t) => {
  const { root } = fixture(t)
  cache.setDays(30)
  const db = new DatabaseSync(path.join(root, 'cache-usage.sqlite'))
  try {
    for (const [old, expected] of [
      [7, 15],
      [90, 0],
      [30, 30],
      [0, 0],
    ]) {
      db.prepare('UPDATE policy SET days=? WHERE id=1').run(old)
      assert.equal(cache.maintenance().days, expected)
      assert.equal(db.prepare('SELECT days FROM policy WHERE id=1').get().days, expected)
    }
    cache.setDays(15)
    assert.equal(cache.maintenance().days, 15)
  } finally {
    db.close()
  }
})
test('看卡片不续期，打开片子保护预览，两类临时文件同周期过期', async (t) => {
  const { run, root } = fixture(t)
  const clip = run('preview', { frame: 0 }).path
  const shared = fileURLToPath(run('reviewStart', { force: true }).url)
  const db = new DatabaseSync(path.join(root, 'cache-usage.sqlite'))
  const now = Date.now()
  db.prepare('UPDATE usage SET used=?').run(now - 20 * day)
  db.close()
  cache.setDays(15)
  const sample = cache.maintenance().previews[0].sample
  assert.match(await cache.thumbnail(sample), /^data:image\/jpeg;base64,/)
  assert.equal(await cache.thumbnail({ ...sample, stamp: 'changed' }), null)
  assert.equal(cache.maintenance({ mode: 'expire', now }).removed, 1)
  assert(fs.existsSync(clip) && !fs.existsSync(shared))
  run('reviewStart', { force: true })
  assert.equal(cache.maintenance({ mode: 'expire', now: now + 16 * day }).removed, 2)
  assert(!fs.existsSync(clip) && !fs.existsSync(shared))
})
test('预览条只截取单帧，卡片所指的记录身份变化不清理', async (t) => {
  const { project, preview, run } = fixture(t)
  const clip = run('preview', { frame: 0 }).path
  const id = require('../engine/review.cjs').cacheId(run('show').state)
  const strip = path.join(preview, `review-${id}.mp4.jpg`)
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=2880x90', '-frames:v', '1', strip])
  const { sample } = cache.maintenance().previews[0]
  assert.equal(sample.file, strip)
  const image = await cache.thumbnail(sample)
  const result = execFileSync(
    require('../engine/media.cjs').ffprobe,
    ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', 'pipe:0'],
    { input: Buffer.from(image.split(',')[1], 'base64') },
  )
  assert.equal(result.toString().trim(), '160,90')
  assert.throws(
    () => cache.maintenance({ mode: 'clear', project, expectedDir: preview, expectedIdentity: 'other' }),
    /片子已变化/,
  )
  assert(fs.existsSync(strip) && fs.existsSync(clip))
})
test('后台工作线程与手动确认：取消不执行、确认回读结果，策略保留', async (t) => {
  const { run } = fixture(t)
  const shared = fileURLToPath(run('reviewStart', { force: true }).url)
  const clip = run('preview', { frame: 0 }).path
  const app = new EventEmitter()
  let handle,
    response = 0
  require('../desktop/cache-ipc.cjs').install({
    app,
    ipcMain: { handle: (_, fn) => (handle = fn) },
    dialog: { showMessageBox: async () => ({ response }) },
    getWindow: () => null,
    getCurrent: () => null,
  })
  t.after(() => app.emit('before-quit'))
  const invoke = (action, options) => handle(null, action, options)
  const info = await invoke('days', { days: 15 })
  assert.equal(info.days, 15)
  assert.equal(info.shared.count, 1)
  const { id } = info.previews[0]
  assert(!JSON.stringify(info.previews).includes(clip))
  await assert.rejects(invoke('clear', { dir: info.shared.dir }), /选择要清理的片子/)
  assert.equal(await invoke('clear', { id }), null)
  assert(fs.existsSync(clip))
  response = 1
  assert.equal((await invoke('clear', { id })).removed, 1)
  assert(!fs.existsSync(clip))
  assert(fs.existsSync(shared))
  await assert.rejects(invoke('clear', { id }), /选择要清理的片子/)
  assert.equal((await invoke('list')).total, fs.statSync(shared).size)
})
