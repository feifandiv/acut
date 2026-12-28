const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { fileURLToPath } = require('node:url')
const { dispatch } = require('../cli.cjs')
const catalog = require('../engine/catalog.cjs')
const { ffmpeg, digest } = require('../engine/media.cjs')
const { origins, frameDir } = require('../engine/relocated-assets.cjs')

function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-relocation-')))
  const prev = process.env.ACUT_HOME
  process.env.ACUT_HOME = home
  t.after(() => {
    if (prev === undefined) delete process.env.ACUT_HOME
    else process.env.ACUT_HOME = prev
    assert.equal(path.dirname(home), fs.realpathSync(os.tmpdir()))
    assert(path.basename(home).startsWith('acut-relocation-'))
    fs.rmSync(home, { recursive: true, force: true })
  })
  const old = path.join(home, '作品', 'Acut审片')
  fs.mkdirSync(path.join(old, '成片'), { recursive: true })
  const movie = (color) => {
    const file = path.join(old, '成片', color + '.mp4')
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=${color}:s=320x180:r=25:d=1`,
      '-c:v',
      'libx264',
      file,
    ])
    return file
  }
  const file = path.join(old, '样例.acut')
  const first = movie('red')
  catalog.submit(file, { movie: first, requestId: 'first' })
  return { home, old, file, first, movie }
}

test('确认后才重连，跨轮次播放、旧名截图、恢复副本及再次搬迁不改工程历史', (t) => {
  const { home, old, file, first, movie } = fixture(t)
  const image =
    'data:image/jpeg;base64,' +
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-i',
      first,
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-c:v',
      'mjpeg',
      '-',
    ]).toString('base64')
  const images = { original: image, marked: image, thumb: image }
  dispatch(
    file,
    { action: 'apply', base: 1, ops: [{ op: 'annotate', id: 'note', frame: 2, text: '原批注', images }] },
    'human',
  )
  const second = movie('blue')
  catalog.submit(file, { movie: second, requestId: 'second', base: 2 })
  const before = catalog.rounds(file),
    original = digest(file)
  const moved = path.join(home, '月份归档'),
    renamed = path.join(moved, '改名.acut')
  fs.renameSync(old, moved)
  fs.renameSync(path.join(moved, path.basename(file)), renamed)
  assert.deepEqual(catalog.summary(renamed).missing, [second])
  const row = catalog.register(renamed, file)
  assert.deepEqual(row.missing, [])
  assert.equal(row.source, path.join(moved, '成片', 'blue.mp4'))
  assert.deepEqual(catalog.rounds(renamed), before)
  for (const [rev, color] of [
    [2, 'red'],
    [3, 'blue'],
  ]) {
    const play = dispatch(renamed, { action: 'reviewStart', rev }, 'human')
    assert.equal(fileURLToPath(play.url), path.join(moved, '成片', color + '.mp4'))
    assert.deepEqual(dispatch(renamed, { action: 'check', rev }).offline, [])
    const [note] = dispatch(renamed, { action: 'annotations', rev }).annotations
    assert.equal(note.text, '原批注')
    assert.equal(note.evidence, 'saved')
    assert.equal(frameDir(renamed, note.capture), path.dirname(note.images.original))
    assert.equal(
      dispatch(renamed, { action: 'reviewImage', rev, id: 'note', kind: 'original' }, 'human'),
      image,
    )
  }
  const copy = catalog.recover(renamed, 2, path.join(home, '修订副本.acut'))
  assert.equal(dispatch(copy, { action: 'annotations' }).annotations[0].evidence, 'saved')
  assert.equal(digest(renamed), original)
  const again = path.join(home, '再次归档')
  fs.renameSync(moved, again)
  const current = path.join(again, '改名.acut')
  assert.deepEqual(catalog.register(current, renamed).missing, [])
  assert.deepEqual(origins(current, row.identity), [renamed, file])
  assert.deepEqual(dispatch(current, { action: 'reviewSubtitles' }, 'human').origins, [renamed, file])
  assert.equal(dispatch(current, { action: 'annotations' }).annotations[0].evidence, 'saved')
  assert.equal(digest(current), original)
})

test('同名同长度错误副本、越界软链接、缓存后修改均拒绝接回，正确文件回到原位即重试', (t) => {
  const { home, old, file, first } = fixture(t)
  const bytes = fs.readFileSync(first)
  const wrong = Buffer.from(bytes)
  wrong[0] ^= 1
  const moved = path.join(home, '归档')
  const current = path.join(moved, path.basename(file))
  fs.renameSync(old, moved)
  const target = path.join(moved, '成片', path.basename(first))
  const unrelated = path.join(home, '其他作品.mp4')
  fs.writeFileSync(unrelated, bytes)
  fs.symlinkSync(unrelated, path.join(moved, path.basename(first)))
  fs.writeFileSync(target, wrong)
  assert.deepEqual(catalog.register(current, file).missing, [first])
  fs.writeFileSync(target, bytes)
  assert.deepEqual(catalog.summary(current).missing, [])
  const next = path.join(home, '新目录')
  fs.renameSync(moved, next)
  const movedFile = path.join(next, path.basename(file))
  const row = catalog.register(movedFile, current)
  assert.deepEqual(row.missing, [])
  fs.writeFileSync(row.source, wrong)
  assert.deepEqual(catalog.summary(movedFile).missing, [first])
})
