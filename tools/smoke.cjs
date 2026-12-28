const { spawnSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')

// Run one application at a time. Every suite also uses its own user-data-dir.
const executable = process.env.ACUT_BUNDLE
  ? [path.resolve(process.env.ACUT_BUNDLE, 'Contents/MacOS/Acut')]
  : []
const root = path.resolve(__dirname, '..')
const tests = fs
  .readdirSync(path.join(root, 'test'))
  .filter((name) => name.endsWith('-desktop.cjs'))
  .sort()
const failed = []
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-suite-')))
for (const name of tests) {
  console.log('验证', name)
  const result = spawnSync(process.execPath, [path.join('test', name), ...executable], {
    cwd: root,
    env: { ...process.env, ACUT_HOME: home },
    stdio: 'inherit',
    timeout: 180000,
  })
  if (result.status !== 0) {
    failed.push(name)
    if (result.error) console.error(result.error.message)
  }
}
console.log(`窗口回归：${tests.length - failed.length}/${tests.length}`, failed)
if (failed.length || !tests.length) process.exitCode = 1
else if (path.dirname(home) === fs.realpathSync(os.tmpdir()) && path.basename(home).startsWith('acut-suite-'))
  fs.rmSync(home, { recursive: true, force: true })
