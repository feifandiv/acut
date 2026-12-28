const assert = require('node:assert/strict')

function nextVersion(previous, size = 'patch') {
  const parts = previous.split('.').map(Number)
  const index = ['major', 'minor', 'patch'].indexOf(size)
  assert(index >= 0 && parts.length === 3 && parts.every(Number.isSafeInteger), '请核对版本和改动级别')
  parts[index]++
  return parts.fill(0, index + 1).join('.')
}

function checkRelease() {
  const { version } = require('../package.json')
  const lock = require('../package-lock.json')
  const [[current, , , , size], [previous]] = require('../desktop/releases.js')
  assert.equal(current, nextVersion(previous, size), '本次交付的版本号与改动级别不符')
  for (const value of [version, lock.version, lock.packages[''].version])
    assert.equal(value, current, '应用、锁文件与更新说明的版本不一致')
  return version
}
module.exports = { nextVersion, checkRelease }
