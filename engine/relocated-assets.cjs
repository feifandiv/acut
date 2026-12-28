// Relocations belong to this Mac's catalog, never to the immutable revision log.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const { digest, guard } = require('./media.cjs')
const store = require('./store.cjs')
const byConnection = new WeakMap(),
  byState = new WeakMap()
const stateOrigins = (state) => byState.get(state) || []

// SQLite resolves /tmp and other aliases. A previous location may no longer exist.
function canonical(file) {
  try {
    return fs.realpathSync(file)
  } catch {
    const parent = path.dirname(file)
    return parent === file ? file : path.join(canonical(parent), path.basename(file))
  }
}
function lookup(file, identity) {
  const home = process.env.ACUT_HOME || path.join(os.homedir(), 'Library/Application Support/Acut')
  const catalog = path.join(home, 'review-catalog.sqlite')
  if (!file || !fs.existsSync(catalog)) return null
  const db = new DatabaseSync(catalog, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=2000')
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='relocations'").get())
      return null
    const row = db
      .prepare('SELECT origins FROM relocations WHERE file=? AND identity=?')
      .get(canonical(file), identity)
    return row ? JSON.parse(row.origins) : null
  } finally {
    db.close()
  }
}
const origins = (file, identity) => lookup(file, identity)?.projects || []

// Only try exact relative paths in the moved tree and the two local movie
// locations. Never enumerate a personal directory or follow a link out of it.
function candidates(file, projects, original) {
  const here = path.dirname(file)
  const paths = new Set()
  for (const previous of projects) {
    const before = path.dirname(previous)
    const relative = path.relative(before, original)
    const parts = relative.split(path.sep)
    if (parts[0] !== '..' || (parts[1] !== '..' && path.basename(before) === path.basename(here)))
      paths.add(path.resolve(here, relative))
  }
  if (!fs.existsSync(original)) {
    paths.add(path.join(here, path.basename(original)))
    paths.add(path.join(here, '成片', path.basename(original)))
  }
  paths.delete(original)
  return paths
}
function stamp(file, size) {
  const st = fs.statSync(file, { bigint: true })
  if (st.isFile() && Number(st.size) === size)
    return {
      id: [st.dev, st.ino, st.mtimeNs, st.ctimeNs, st.size].join(':'),
      // Match Node's Stats.mtimeMs without first rounding all nanoseconds to double.
      mtime: Number(st.mtimeNs / 1000000000n) * 1000 + Number(st.mtimeNs % 1000000000n) / 1e6,
    }
}
function resolve(file, mapping, state) {
  for (const a of Object.values(state.assets)) {
    if (!a.sha || !path.isAbsolute(a.file)) continue
    for (const target of candidates(file, mapping.projects, a.file)) {
      try {
        if (fs.realpathSync(target) !== target) continue
        const stat = stamp(target, a.size)
        if (!stat) continue
        // A worker is short lived. Reuse the full digest across workers only
        // while the inode, size, nanosecond modification and change times match.
        if (mapping.verified[target]?.id !== stat.id) {
          const sha = digest(target)
          if (stamp(target, a.size)?.id !== stat.id) continue
          mapping.verified[target] = { id: stat.id, sha }
        }
        if (mapping.verified[target].sha !== a.sha) continue
        a.file = target
        a.mtime = stat.mtime
        break
      } catch {
        // Offline or unreadable: preserve the original path for manual relinking.
      }
    }
  }
}
function prepare(previous, file, identity) {
  const projects = [...new Set([previous, ...origins(previous, identity)])]
  const mapping = { projects, verified: {} }
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN')
    guard(store.identity(db) === identity, '审片记录身份已变化，请重新定位')
    resolve(canonical(file), mapping, store.read(db, store.head(db), { relocate: false }))
    return mapping
  } finally {
    db.close()
  }
}
function remember(db, identity, previous, file, mapping = prepare(previous, file, identity)) {
  db.prepare('DELETE FROM relocations WHERE file=? AND identity=?').run(canonical(previous), identity)
  db.prepare('INSERT OR REPLACE INTO relocations(identity,file,origins) VALUES(?,?,?)').run(
    identity,
    canonical(file),
    JSON.stringify(mapping),
  )
}
function project(db, state) {
  const file = db.location()
  if (!file) return
  if (!byConnection.has(db)) byConnection.set(db, lookup(file, store.identity(db)))
  const mapping = byConnection.get(db)
  byState.set(state, mapping?.projects || [])
  if (mapping) resolve(file, mapping, state)
}

// A capture UUID is stored in its revision. If only the project was renamed,
// its original .review folder can still be beside the new project name.
function frameDir(file, key, state) {
  guard(/^[a-f0-9-]{36}$/.test(key), '截图编号无效')
  const dir = (p) => path.join(p + '.review', 'frames', key)
  const preferred = dir(file)
  if (fs.existsSync(preferred)) return preferred
  let previous = byState.get(state)
  if (!previous) {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      db.exec('PRAGMA trusted_schema=OFF')
      previous = origins(file, store.identity(db))
    } finally {
      db.close()
    }
  }
  for (const old of previous) {
    const alternate = dir(path.join(path.dirname(canonical(file)), path.basename(old)))
    if (fs.existsSync(alternate) && fs.realpathSync(alternate) === alternate) return alternate
  }
  return preferred
}
module.exports = { prepare, remember, origins, stateOrigins, project, frameDir }
