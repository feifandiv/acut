// Look for review databases, never for media. Automatic discovery only follows
// the old folder structure and recognizable archive folders near its last home.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { guard } = require('./media.cjs')

const excluded = /^(?:\.|node_modules$)|\.(?:app|cache|review|bundle|photoslibrary)$/i
const archive = /归档|存档|审片|archive|^20\d\d(?:[-年_. ]?\d{1,2}月?)?$/i
const broad = new Set([
  '/',
  '/Users',
  '/Volumes',
  '/private',
  '/private/tmp',
  '/tmp',
  os.homedir(),
  ...['Desktop', 'Documents', 'Downloads', 'Library', 'Movies', 'Pictures'].map((d) =>
    path.join(os.homedir(), d),
  ),
])

function search(rows, root) {
  const files = new Set(),
    queue = [],
    seen = new Set()
  const add = (dir, depth, expected) => {
    if (depth > (root ? 10 : 6) || queue.length >= 3000) return
    const key = JSON.stringify([dir, expected])
    if (seen.has(key)) return
    seen.add(key)
    queue.push({ dir, depth, expected })
  }
  if (root) {
    guard(path.isAbsolute(root) && !broad.has(path.resolve(root)), '请选择具体的作品或归档文件夹')
    add(fs.realpathSync(root), 0)
  } else
    for (const { file } of rows) {
      let dir = path.dirname(file)
      const expected = []
      while (!fs.existsSync(dir) && expected.length < 5) {
        expected.unshift(path.basename(dir))
        dir = path.dirname(dir)
      }
      if (broad.has(dir) || !fs.existsSync(dir)) continue
      add(dir, 0, expected)
      // A record can also be moved up a level, leaving its old folder in place.
      if (!expected.length && !broad.has(path.dirname(dir))) add(path.dirname(dir), 0, [path.basename(dir)])
    }
  let remaining = root ? 60000 : 16000
  const entries = new Map()
  for (const { dir, depth, expected } of queue) {
    if (!remaining || files.size >= 1000) break
    if (!entries.has(dir)) {
      const children = []
      entries.set(dir, children)
      let handle
      try {
        if (broad.has(fs.realpathSync(dir)) || fs.lstatSync(dir).isSymbolicLink()) continue
        handle = fs.opendirSync(dir)
        let item
        while (remaining && (item = handle.readSync())) {
          remaining--
          if (!excluded.test(item.name) && !item.isSymbolicLink()) children.push(item)
        }
      } catch {
        continue
      } finally {
        handle?.closeSync()
      }
    }
    for (const item of entries.get(dir)) {
      const file = path.join(dir, item.name)
      if (item.isFile() && item.name.endsWith('.acut')) {
        files.add(file)
        if (files.size >= 1000) break
      } else if (item.isDirectory()) {
        if (root) add(file, depth + 1)
        else if (item.name === expected[0]) add(file, depth + 1, expected.slice(1))
        else if (archive.test(item.name) && (depth < 2 || !expected.length)) add(file, depth + 1, expected)
      }
    }
  }
  return files
}
module.exports = { search }
