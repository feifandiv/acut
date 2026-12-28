const { test } = require('node:test')
const assert = require('node:assert/strict')
const { url } = require('../desktop/public-links.cjs')
const { ignore, runtime } = require('../tools/files.cjs')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawnSync } = require('node:child_process')

function scratch(t) {
  const base = fs.realpathSync(os.tmpdir())
  const dir = fs.mkdtempSync(path.join(base, 'acut-media-check-'))
  t.after(() => {
    assert.equal(path.dirname(dir), base)
    assert.equal(fs.realpathSync(dir), dir)
    fs.rmSync(dir, { recursive: true })
  })
  return dir
}

test('媒体工具可分别指定，缺失时报错，应用内绝不借用外部程序', (t) => {
  const root = scratch(t)
  const source = require.resolve('../engine/media.cjs')
  const resources = path.join(root, 'Acut.app/Contents/Resources')
  const packaged = path.join(resources, 'app/engine/media.cjs')
  fs.mkdirSync(path.dirname(packaged), { recursive: true })
  fs.copyFileSync(source, packaged)
  const load = (file, overrides) =>
    spawnSync(
      process.execPath,
      [
        '-e',
        'const {ffmpeg, ffprobe}=require(process.argv[1]);console.log(JSON.stringify([ffmpeg,ffprobe]))',
        file,
      ],
      {
        env: { ...process.env, ACUT_FFMPEG: process.execPath, ACUT_FFPROBE: '/bin/sh', ...overrides },
        encoding: 'utf8',
      },
    )
  assert.deepEqual(JSON.parse(load(source).stdout), [process.execPath, '/bin/sh'])
  assert.match(load(source, { ACUT_FFMPEG: 'ffmpeg' }).stderr, /ACUT_FFMPEG/)
  assert.match(load(source, { ACUT_FFPROBE: root }).stderr, /ACUT_FFPROBE/)
  const pair = ['ffmpeg', 'ffprobe'].map((name) => path.join(resources, name))
  fs.writeFileSync(pair[0], 'stub', { mode: 0o755 })
  assert.match(load(packaged).stderr, /ffprobe.*重新安装/)
  fs.writeFileSync(pair[1], 'stub', { mode: 0o755 })
  assert.deepEqual(JSON.parse(load(packaged).stdout), pair)
  assert.deepEqual(
    JSON.parse(load(source, { ACUT_FFMPEG: '', ACUT_FFPROBE: '', PATH: resources }).stdout),
    pair,
  )
  assert(
    !Object.keys(require('../package-lock.json').packages).some((key) => key.includes('@ffprobe-installer/')),
  )
})

test('正式归档路径不可越界、穿过链接或覆盖旧包', (t) => {
  const dir = scratch(t)
  fs.mkdirSync(path.join(dir, 'dist/1.0.6/next'), { recursive: true })
  fs.symlinkSync(dir, path.join(dir, 'dist/link'))
  const { archiveDir } = require('../tools/package.cjs')
  const prev = process.cwd()
  try {
    process.chdir(dir)
    const pick = (out) => archiveDir('1.0.6', out, true)
    assert.equal(pick('dist/1.0.6/next'), 'dist/1.0.6/next')
    assert.equal(pick('dist/fresh'), 'dist/fresh')
    for (const invalid of [
      '',
      'dist',
      'dist/link/out',
      '../dist/new',
      '/tmp/foo',
      'dist/a/../b',
      'dist/1.0.6',
    ])
      assert.throws(() => pick(invalid))
    assert.throws(() => pick(undefined), /覆盖/)
    assert.throws(() => archiveDir('1.0.6', 'dist/1.0.6', false), /覆盖/)
  } finally {
    process.chdir(prev)
  }
})

test('本地版仅开放官网，正式版仅允许预设地址', () => {
  const repo = 'https://github.com/feifandiv/acut'
  assert.equal(url('home', false), 'https://feifan-life.cn/acut.html')
  for (const [key, suffix] of Object.entries({
    source: '',
    issues: '/issues',
    license: '/blob/main/LICENSE',
  })) {
    assert.throws(() => url(key, false))
    assert.equal(url(key, true), repo + suffix)
  }
  for (const value of [null, ['home'], 'toString', '__proto__', 'file:///tmp', repo, 'home?debug=1'])
    assert.throws(() => url(value, true))
})

test('应用只带运行文件、声明和两份离线教程，不混入开发资料', () => {
  for (const file of runtime) assert.equal(ignore('/' + file), false)
  assert.deepEqual(
    runtime.filter((f) => f.endsWith('.mp4')),
    ['desktop/demo/guide.mp4', 'desktop/demo/overview.mp4'],
  )
  for (const file of [
    '.git',
    '.env',
    'desktop/demo/other.mp4',
    'desktop/private.js',
    'test',
    'docs',
    'engine/data.acut',
    'node_modules/.npmrc',
  ])
    assert.equal(ignore('/' + file), true)
})
