const { test } = require('node:test')
const assert = require('node:assert/strict')
const { url } = require('../desktop/public-links.cjs')
const { ignore, runtime } = require('../tools/files.cjs')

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
