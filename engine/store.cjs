const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs'),
  { guard, hash } = require('./media.cjs')
function open(file, create = false) {
  if (create) {
    fs.closeSync(fs.openSync(file, 'wx', 0o600))
  } else guard(fs.existsSync(file), '工程不存在')
  const db = new DatabaseSync(file, { allowExtension: false })
  db.exec('PRAGMA busy_timeout=4000;PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL;')
  if (create)
    db.exec(
      'PRAGMA user_version=1;CREATE TABLE versions(rev INTEGER PRIMARY KEY,at TEXT,author TEXT,note TEXT,full INTEGER,body TEXT);CREATE TABLE jobs(id TEXT PRIMARY KEY,rev INTEGER,status TEXT,detail TEXT);',
    )
  else guard(db.prepare('PRAGMA user_version').get().user_version === 1, '无法识别此版本的 Acut 工程')
  return db
}
const head = (db) => db.prepare('select coalesce(max(rev),0) rev from versions').get().rev
const identity = (db) => hash(db.prepare('SELECT at,body FROM versions WHERE rev=1').get())
function read(db, rev = head(db), { relocate = true } = {}) {
  const rows = db
    .prepare(
      'select * from versions where rev between (select max(rev) from versions where full=1 and rev<=?) and ? order by rev',
    )
    .all(rev, rev)
  guard(rows.at(-1)?.rev === rev, '版本不存在')
  const state = JSON.parse(rows[0].body)
  state.annotations ??= {}
  for (const r of rows.slice(1))
    for (const [key, id, val] of JSON.parse(r.body)) {
      if (id === null) state[key] = val
      else if (val === null) delete state[key][id]
      else state[key][id] = val
    }
  // Normalize only after replay. Opening a legacy revision never rewrites its records.
  state.canvas ??= require('./format.cjs').canvas()
  for (const n of Object.values(state.annotations)) {
    n.text ??= [n.problem, n.wish].filter((t) => t?.trim()).join('\n')
    delete n.problem
    delete n.wish
  }
  // Legacy review-only captions were added as visible subtitle clips. Project
  // them into the proofreading track after replay, never rewrite the ledger.
  if (
    state.reviewMovie &&
    state.assets[state.reviewMovie] &&
    state.clips.screen?.asset === state.reviewMovie &&
    Object.values(state.clips).every((c) => c.id === 'screen' || c.track === 'sub')
  ) {
    const subs = Object.values(state.clips).filter((c) => c.track === 'sub')
    if (subs.length) {
      const rows = subs
        .filter((c) => !c.disabled && c.text)
        .sort((a, b) => a.start - b.start)
        .map((c) => ({ text: c.text, at: c.start, end: c.end }))
      if (rows.length && state.subtitleTrack?.sha !== state.assets[state.reviewMovie].sha)
        state.subtitleTrack = { sha: state.assets[state.reviewMovie].sha, rows, legacy: true }
      for (const c of subs) {
        delete state.clips[c.id]
        delete state.locks[c.id]
      }
    }
  }
  if (relocate) require('./relocated-assets.cjs').project(db, state)
  return state
}
function delta(a, b) {
  const changes = []
  for (const k of Object.keys(b)) {
    if (a[k] === b[k]) continue
    if (
      ![
        'assets',
        'clips',
        'plans',
        'components',
        'locks',
        'waivers',
        'offers',
        'bindings',
        'annotations',
      ].includes(k)
    ) {
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) changes.push([k, null, b[k]])
    } else
      for (const id of new Set([...Object.keys(a[k]), ...Object.keys(b[k])]))
        if (JSON.stringify(a[k][id]) !== JSON.stringify(b[k][id])) changes.push([k, id, b[k][id] ?? null])
  }
  return changes
}
function save(db, base, old, state, author, note) {
  // A new full snapshot stops obsolete subtitle clips from reappearing on replay.
  const full = base % 20 === 0 || (old?.subtitleTrack?.legacy && !state.subtitleTrack?.legacy),
    body = JSON.stringify(full ? state : delta(old, state))
  db.exec('BEGIN IMMEDIATE')
  try {
    guard(head(db) === base, '版本已更新，请重新读取后再提交')
    db.prepare('insert into versions values(?,?,?,?,?,?)').run(
      base + 1,
      new Date().toISOString(),
      author,
      note,
      Number(full),
      body,
    )
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
const history = (db) => db.prepare('select rev,at,author,note from versions order by rev desc').all()
module.exports = { open, head, identity, read, save, history }
