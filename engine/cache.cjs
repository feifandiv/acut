// Cache maintenance is distinct from the immutable project and its evidence.
// Only files produced by Acut (or reconstructible from a legacy revision) qualify.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { randomUUID } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { guard, ffmpeg } = require('./media.cjs')
const execFile = require('node:util').promisify(require('node:child_process').execFile)
const day = 86400000
const home = () => process.env.ACUT_HOME || path.join(os.homedir(), 'Library/Application Support/Acut')
const standard = () => path.join(home(), 'Playback')
const sharedName = /^[a-f0-9]{64}\.mp4(?:\.jpg|\.start\.mp4)?$/
const previewName = /^(?:review-[a-f0-9]{64}\.mp4(?:\.jpg)?|[a-f0-9]{64}\.(?:mkv|mp4))$/
const protectedFolder = /\.(?:acut\.review|app|photoslibrary)(?:\/|$)/i

function transaction(fn) {
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path.join(home(), 'cache-usage.sqlite'))
  try {
    db.exec(`PRAGMA busy_timeout=4000; PRAGMA trusted_schema=OFF;
      CREATE TABLE IF NOT EXISTS policy(id INTEGER PRIMARY KEY, days INTEGER, folder TEXT);
      INSERT OR IGNORE INTO policy VALUES(1,30,NULL);
      CREATE TABLE IF NOT EXISTS directories(dir TEXT PRIMARY KEY, stamp TEXT);
      CREATE TABLE IF NOT EXISTS usage(file TEXT PRIMARY KEY, stamp TEXT, used INTEGER);
      CREATE TABLE IF NOT EXISTS viewed(identity TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS busy(token TEXT PRIMARY KEY,dir TEXT,pid INTEGER);
      BEGIN IMMEDIATE`)
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } finally {
    db.close()
  }
}
function policy(db) {
  const { days: saved, folder } = db.prepare('SELECT days,folder FROM policy WHERE id=1').get()
  // Never shorten a retention period chosen before 1.0.5.
  const days = saved === 7 ? 15 : saved === 90 ? 0 : saved
  if (days !== saved) db.prepare('UPDATE policy SET days=? WHERE id=1').run(days)
  return { days, folder: folder || standard(), custom: !!folder }
}
function directory(dir) {
  guard(path.isAbsolute(dir) && path.normalize(dir) === dir, '缓存位置无效')
  const st = fs.lstatSync(dir)
  const real = fs.realpathSync(dir)
  guard(
    st.isDirectory() && !protectedFolder.test(real) && st.uid === process.getuid(),
    '缓存目录不安全，操作已停止',
  )
  return `${st.dev}:${st.ino}`
}
function validRoot(db, dir, shared) {
  const stamp = directory(dir)
  if (shared && dir !== standard()) {
    guard(
      path.basename(dir) === 'Acut-Playback' &&
        db.prepare('SELECT stamp FROM directories WHERE dir=?').get(dir)?.stamp === stamp,
      '共享目录已移动或不可用，请重新选择',
    )
  } else if (!shared) guard(dir.endsWith('.acut.cache'), '预览目录不匹配')
  return stamp
}
function setDays(days) {
  guard([0, 15, 30].includes(days), '清理周期无效')
  transaction((db) => db.prepare('UPDATE policy SET days=? WHERE id=1').run(days))
}
// Direct playback can bypass all per-project preview files. Refresh their
// retention clock on an actual open, not when browsing the cache gallery.
function opened(identity) {
  transaction((db) => db.prepare('INSERT OR REPLACE INTO viewed VALUES(?,?)').run(identity, Date.now()))
}
function selectFolder(parent) {
  transaction((db) => {
    let dir = null
    if (parent != null) {
      const base = fs.realpathSync(parent)
      guard(
        path.isAbsolute(parent) &&
          fs.statSync(base).isDirectory() &&
          !protectedFolder.test(base) &&
          !/\.acut\.cache(?:\/|$)/i.test(base),
        '请选择普通文件夹，不要选择审片资料或程序目录',
      )
      dir = path.join(base, 'Acut-Playback')
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { mode: 0o700 })
        db.prepare('INSERT OR REPLACE INTO directories VALUES(?,?)').run(dir, directory(dir))
      } else validRoot(db, dir, true)
      fs.accessSync(dir, fs.constants.W_OK | fs.constants.R_OK)
    }
    db.prepare('UPDATE policy SET folder=? WHERE id=1').run(dir)
  })
}
function playbackRoot() {
  return transaction((db) => {
    const { folder, custom } = policy(db)
    if (!custom) fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
    validRoot(db, folder, true)
    return folder
  })
}
// A lease protects the whole cache directory while ffmpeg or a renderer uses it,
// including the intervals between writes of individual segments.
function use(dir, fn) {
  const token = randomUUID()
  transaction((db) => {
    const shared = dir === policy(db).folder
    if (!shared) {
      guard(dir.endsWith('.acut.cache') && fs.statSync(dir.slice(0, -6)).isFile(), '审片记录不存在')
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 })
    }
    validRoot(db, dir, shared)
    db.prepare('INSERT INTO busy VALUES(?,?,?)').run(token, fs.realpathSync(dir), process.pid)
  })
  const end = () => transaction((db) => db.prepare('DELETE FROM busy WHERE token=?').run(token))
  let value
  try {
    value = fn(dir)
  } finally {
    if (!value?.then) end()
  }
  return value?.then ? value.finally(end) : value
}
function signature(file) {
  const st = fs.lstatSync(file, { bigint: true })
  if (!st.isFile() || st.nlink !== 1n || Number(st.uid) !== process.getuid()) return null
  return { stamp: [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':'), bytes: Number(st.size) }
}
function touch(files) {
  transaction((db) => {
    const save = db.prepare('INSERT OR REPLACE INTO usage VALUES(?,?,?)')
    for (const file of files) {
      if (!fs.existsSync(file)) continue
      const stat = signature(file)
      if (stat) save.run(fs.realpathSync(file), stat.stamp, Date.now())
    }
  })
}
function projects() {
  const catalog = path.join(home(), 'review-catalog.sqlite')
  if (!fs.existsSync(catalog)) return []
  const db = new DatabaseSync(catalog, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=4000')
    return db
      .prepare('SELECT file,identity,summary FROM projects WHERE identity IS NOT NULL')
      .all()
      .filter((r) => path.isAbsolute(r.file) && r.file.endsWith('.acut'))
  } finally {
    db.close()
  }
}
// Recompute exact legacy cache names instead of adopting arbitrary files with
// cache-like extensions. Keep a separate exclusion set for imports and exports.
function collect(row, preview, shared, sources) {
  const store = require('./store.cjs')
  guard(fs.lstatSync(row.file).isFile(), '无法确认审片记录')
  const db = new DatabaseSync(row.file, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=2000; BEGIN')
    guard(store.identity(db) === row.identity, '审片记录身份已改变')
    const protect = (p) => {
      if (typeof p !== 'string' || !path.isAbsolute(p)) return
      // Only inspect a potential collision, never resolve unrelated personal media.
      if (!sharedName.test(path.basename(p)) && !previewName.test(path.basename(p))) return
      sources.add(p)
      if (fs.existsSync(p)) sources.add(fs.realpathSync(p))
    }
    for (const { detail } of db.prepare("SELECT detail FROM jobs WHERE status='complete'").iterate())
      protect(JSON.parse(detail).output)
    const legacySegments = new Set(
      preview.files.filter((f) => !f.known && !f.name.startsWith('review-')).map((f) => f.name),
    )
    const legacyPreview = preview.files.some((f) => !f.known)
    const seen = new Set()
    for (const { rev } of db
      .prepare(
        `SELECT rev FROM versions WHERE full=1 OR body LIKE '%"assets"%' OR body LIKE '%"clips"%' OR body LIKE '%"components"%' OR body LIKE '%"fps"%' OR body LIKE '%"canvas"%'`,
      )
      .iterate()) {
      const s = store.read(db, rev, { relocate: false })
      for (const a of Object.values(s.assets)) {
        protect(a.file)
        protect(a.source)
      }
      const a = s.assets[s.reviewMovie]
      if (a && s.clips.screen) {
        const { id } = require('./playback.cjs').location(a, s.fps, s.clips.screen.end, shared.dir)
        for (const suffix of ['.mp4', '.mp4.start.mp4', '.mp4.jpg']) shared.legacy.add(id + suffix)
      }
      if (!legacyPreview) continue
      const key = require('./review.cjs').cacheId(s)
      if (seen.has(key)) continue
      seen.add(key)
      preview.legacy.add(`review-${key}.mp4`)
      preview.legacy.add(`review-${key}.mp4.jpg`)
      if (legacySegments.size) {
        const total = require('./checks.cjs').length(s)
        for (const [seconds, draft] of [
          [6, true],
          [15, true],
          [15, false],
        ]) {
          const step = seconds * s.fps
          for (
            let from = 0;
            legacySegments.size && step > 0 && from < total && from / step < 10000;
            from += step
          ) {
            const name = require('./render.cjs').segmentName(s, from, Math.min(from + step, total), draft)
            if (legacySegments.delete(name)) preview.legacy.add(name)
          }
        }
      }
    }
  } finally {
    db.close()
  }
}
function scan(dir, shared, known) {
  const group = { dir, shared, legacy: new Set(), files: [], bytes: 0, count: 0 }
  if (!fs.existsSync(dir)) {
    if (shared && dir !== standard()) group.error = '共享目录不可用，请重新选择或恢复默认位置'
    return group
  }
  try {
    group.stamp = transaction((db) => validRoot(db, dir, shared))
    group.exists = true
    const root = fs.realpathSync(dir)
    for (const name of fs.readdirSync(dir)) {
      if (!(shared ? sharedName : previewName).test(name)) continue
      const file = path.join(root, name)
      const entry = signature(file)
      if (!entry) continue
      const previous = known.get(file)
      if (previous && previous.stamp !== entry.stamp) continue
      group.files.push({ ...entry, file, name, known: !!previous })
    }
  } catch {
    group.error = '缓存位置不可用或不是安全目录'
    group.files = []
  }
  return group
}
function inventory() {
  const { prefs, known } = transaction((db) => ({
    prefs: policy(db),
    known: new Map(
      db
        .prepare('SELECT * FROM usage')
        .all()
        .map((r) => [r.file, r]),
    ),
  }))
  const shared = scan(prefs.folder, true, known),
    sources = new Set(),
    previews = []
  for (const row of projects()) {
    if (!fs.existsSync(row.file)) continue
    const group = scan(row.file + '.cache', false, known)
    group.project = row.file
    group.identity = row.identity
    group.name = JSON.parse(row.summary || '{}').name || path.basename(row.file, '.acut')
    try {
      collect(row, group, shared, sources)
    } catch {
      group.error = '暂时不能核对审片记录'
      group.files = []
    }
    previews.push(group)
  }
  for (const g of [shared, ...previews]) {
    g.files = g.files.filter((f) => !sources.has(f.file) && (f.known || g.legacy.has(f.name)))
    g.count = g.files.length
    g.bytes = g.files.reduce((sum, f) => sum + f.bytes, 0)
  }
  return { prefs, shared, previews }
}
function maintenance({
  mode = 'list',
  project,
  expectedDir,
  expectedIdentity,
  active = [],
  current,
  now = Date.now(),
} = {}) {
  if (mode === 'expire' && transaction(policy).days === 0) return { removed: 0, freed: 0, skipped: 0 }
  const { prefs, shared, previews } = inventory()
  const groups = [shared, ...previews]
  const requested = project == null ? shared : previews.find((g) => g.project === project)
  guard(mode !== 'clear' || (requested && expectedDir === requested.dir), '缓存位置已变化，请重新查看')
  if (mode === 'clear' && expectedIdentity)
    guard(requested.identity === expectedIdentity && !requested.error, '片子已变化，请刷新后再清理')
  const pins = new Set(active.filter((p) => fs.existsSync(p)).map((p) => fs.realpathSync(p)))
  let removed = 0,
    freed = 0,
    skipped = 0
  transaction((db) => {
    const config = policy(db)
    guard(config.folder === prefs.folder && config.days === prefs.days, '配置已更新，请重新检查缓存')
    const busy = new Set()
    for (const r of db.prepare('SELECT * FROM busy').all()) {
      try {
        process.kill(r.pid, 0)
      } catch (e) {
        if (e.code === 'ESRCH') {
          db.prepare('DELETE FROM busy WHERE token=?').run(r.token)
          continue
        }
      }
      busy.add(r.dir)
    }
    const firstSeen = db.prepare('INSERT OR IGNORE INTO usage VALUES(?,?,?)')
    const last = db.prepare('SELECT stamp,used FROM usage WHERE file=?')
    const viewed = db.prepare('SELECT at FROM viewed WHERE identity=?')
    for (const g of groups) {
      if (!g.count) continue
      const clear = mode === 'clear' && g === requested,
        expire = mode === 'expire' && config.days > 0
      const dir = fs.realpathSync(g.dir)
      const lastOpen = expire && g.identity ? viewed.get(g.identity)?.at || 0 : 0
      for (const f of g.files) {
        firstSeen.run(f.file, f.stamp, now)
        if (!clear && !expire) continue
        const r = last.get(f.file)
        if (expire && Math.max(r.used, lastOpen) >= now - config.days * day) continue
        if (busy.has(dir) || pins.has(f.file) || (expire && current && g.project === current)) {
          skipped++
          continue
        }
        try {
          // Revalidate root ownership, directory inode, file identity and path
          // immediately before unlink. No directory or unknown file is removed.
          if (
            validRoot(db, g.dir, g.shared) !== g.stamp ||
            path.dirname(f.file) !== dir ||
            fs.realpathSync(f.file) !== f.file ||
            r.stamp !== f.stamp ||
            signature(f.file)?.stamp !== f.stamp
          ) {
            skipped++
            continue
          }
          fs.unlinkSync(f.file)
          f.removed = true
          db.prepare('DELETE FROM usage WHERE file=?').run(f.file)
          removed++
          freed += f.bytes
          g.bytes -= f.bytes
          g.count--
        } catch {
          skipped++
        }
      }
    }
  })
  const brief = ({ files, legacy, stamp, ...view }) => {
    if (!view.shared && view.count && view.bytes) {
      const available = files.filter((f) => !f.removed && f.bytes)
      // Reuse a filmstrip if available; otherwise sample an existing preview.
      view.sample =
        available.find((f) => f.name.endsWith('.jpg')) ||
        available.find((f) => f.name.startsWith('review-')) ||
        available[0]
    }
    return view
  }
  return {
    days: prefs.days,
    custom: prefs.custom,
    shared: brief(shared),
    previews: previews.map(brief),
    total: groups.reduce((s, g) => s + g.bytes, 0),
    removed,
    freed,
    skipped,
  }
}
// Only the main process supplies a verified inventory entry. No source movie,
// annotation image or renderer-supplied filename is opened to build a card.
async function thumbnail(entry) {
  if (!entry) return null
  const { file, name, stamp } = entry
  const valid = () =>
    path.basename(file) === name &&
    previewName.test(name) &&
    path.dirname(file).endsWith('.acut.cache') &&
    fs.realpathSync(file) === file &&
    signature(file)?.stamp === stamp
  try {
    if (!valid()) return null
    const strip = name.endsWith('.jpg')
    const { stdout } = await execFile(
      ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-threads',
        '1',
        '-f',
        strip ? 'mjpeg' : name.endsWith('.mkv') ? 'matroska' : 'mov',
        '-i',
        file,
        '-an',
        '-frames:v',
        '1',
        '-vf',
        strip ? 'crop=160:90:0:0' : 'scale=480:270:force_original_aspect_ratio=decrease',
        '-threads',
        '1',
        '-c:v',
        'mjpeg',
        '-q:v',
        '4',
        '-f',
        'image2pipe',
        'pipe:1',
      ],
      { encoding: 'buffer', timeout: 4000, maxBuffer: 512 * 1024 },
    )
    return stdout.length && valid() ? 'data:image/jpeg;base64,' + stdout.toString('base64') : null
  } catch {
    return null
  }
}
module.exports = { playbackRoot, setDays, selectFolder, use, touch, maintenance, thumbnail, opened }
