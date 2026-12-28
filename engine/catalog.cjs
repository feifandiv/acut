const { DatabaseSync } = require('node:sqlite')
const path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os')
const { randomUUID } = require('node:crypto')
const { guard, hash, inspect, online } = require('./media.cjs')
const { length, list } = require('./checks.cjs')
const { round } = require('./review.cjs')
const store = require('./store.cjs')
function catalog(work) {
  const home = process.env.ACUT_HOME || path.join(os.homedir(), 'Library', 'Application Support', 'Acut')
  fs.mkdirSync(home, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path.join(home, 'review-catalog.sqlite'))
  try {
    db.exec(`PRAGMA busy_timeout=15000; PRAGMA trusted_schema=OFF;
 CREATE TABLE IF NOT EXISTS projects(file TEXT PRIMARY KEY, identity TEXT, summary TEXT);
 CREATE TABLE IF NOT EXISTS relocations(identity TEXT NOT NULL,file TEXT NOT NULL,origins TEXT NOT NULL,PRIMARY KEY(identity,file));
 CREATE TABLE IF NOT EXISTS approvals(seq INTEGER PRIMARY KEY,identity TEXT NOT NULL,cut TEXT NOT NULL,rev INTEGER NOT NULL,approved INTEGER NOT NULL,actor TEXT NOT NULL,at TEXT NOT NULL,remaining INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS by_record ON approvals(identity,seq);
 CREATE TABLE IF NOT EXISTS opened(identity TEXT PRIMARY KEY, rev INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS submissions(id TEXT PRIMARY KEY, signature TEXT NOT NULL, file TEXT NOT NULL, result TEXT);
 `)
    return work(db)
  } finally {
    db.close()
  }
}
function write(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = work()
    db.exec('COMMIT')
    return value
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
function readProject(file, work) {
  guard(fs.existsSync(file), '未找到审片记录')
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    db.exec('PRAGMA busy_timeout=4000;PRAGMA trusted_schema=OFF;BEGIN')
    guard(db.prepare('PRAGMA user_version').get().user_version === 1, '无法识别审片记录格式')
    const rev = store.head(db)
    const identity = store.identity(db)
    return work(db, rev, identity)
  } finally {
    db.close()
  }
}
function checkpoint(db, rev) {
  return hash(db.prepare('SELECT * FROM versions WHERE rev=?').get(rev))
}
function summary(file) {
  return readProject(file, (db, rev, identity) => {
    const s = store.read(db, rev)
    const delivery = db
      .prepare(
        "SELECT rev,at FROM versions WHERE author='Agent' AND note LIKE '交审 · %' ORDER BY rev DESC LIMIT 1",
      )
      .get()
    const notes = Object.values(s.annotations)
    const review = notes.filter((n) => n.status === 'review').length,
      solved = notes.filter((n) => n.status === 'resolved').length
    const active = list(s).filter((c) => c.asset && !c.disabled)
    const source = s.assets[active.find((c) => c.track === 'main')?.asset]
    let proofCount = s.subtitleTrack?.rows?.length || 0
    if (!proofCount && s.reviewMovie && source)
      try {
        proofCount = require('./subtitles.cjs').lookup(file, s).rows.length
      } catch {}
    const missing = [...new Set(active.map((c) => c.asset))]
      .filter((k) => !s.assets[k] || !online(s.assets[k]))
      .map((k) => s.assets[k]?.file || k)
    return {
      file,
      identity,
      checkpoint: checkpoint(db, rev),
      submittedAt: delivery?.at,
      submissionRev: delivery?.rev,
      cut: s.cutNumber || undefined,
      approvalKey: hash([s.cutNumber || 0, s.assets[s.reviewMovie]?.sha || s.clips]),
      subtitleCount: proofCount,
      name: s.name,
      rev,
      round: round(s),
      duration: length(s) / s.fps,
      canvas: s.canvas,
      fps: s.fps,
      source: source?.file,
      missing,
      updated: db.prepare('select at from versions where rev=?').get(rev).at,
      pending: notes.length - review - solved,
      review,
      solved,
    }
  })
}
function put(db, row) {
  db.prepare(
    'INSERT INTO projects(file,identity,summary) VALUES(?,?,?) ON CONFLICT(file) DO UPDATE SET identity=excluded.identity,summary=excluded.summary',
  ).run(row.file, row.identity, JSON.stringify(row))
}
function register(file, previous) {
  if (previous && previous !== file) {
    relocate([{ previous, file }], true)
    return summary(file)
  }
  const row = summary(file)
  return catalog((db) =>
    write(db, () => {
      const found = db.prepare('SELECT identity FROM projects WHERE file=?').get(file)
      guard(!found?.identity || found.identity === row.identity, '路径已被其他审片记录占用，请先找回原记录')
      put(db, row)
      return row
    }),
  )
}
// Only read the immutable first revision and the last known checkpoint while
// discovering candidates. Do not follow asset paths inside unconfirmed files.
function match(old, db, rev, identity) {
  if (!old || old.identity !== identity) return false
  const saved = JSON.parse(old.summary || '{}')
  if (!saved.rev) return true
  if (rev < saved.rev) return false
  if (saved.checkpoint) return checkpoint(db, saved.rev) === saved.checkpoint
  return db.prepare('SELECT at FROM versions WHERE rev=?').get(saved.rev)?.at === saved.updated
}
function displaced(row) {
  if (!fs.existsSync(row.file)) return true
  if (!row.identity) return false
  try {
    return readProject(row.file, (_, rev, identity) => rev > 0 && row.identity !== identity)
  } catch {
    // A locked or unreadable record may still be the original. Don't replace it.
    return false
  }
}
function discover(root) {
  const missing = catalog((db) =>
    db.prepare('SELECT * FROM projects WHERE identity IS NOT NULL').all(),
  ).filter(displaced)
  if (!missing.length) return []
  const matches = []
  for (const file of require('./review-search.cjs').search(missing, root)) {
    try {
      readProject(file, (db, rev, identity) => {
        for (const old of missing)
          if (match(old, db, rev, identity)) {
            const name = JSON.parse(old.summary || '{}').name || path.basename(old.file, '.acut')
            matches.push({ previous: old.file, file, identity, name, rev, checkpoint: checkpoint(db, rev) })
          }
      })
    } catch {
      /* Unreadable and non-Acut files are not candidates. */
    }
  }
  return matches
}
function relocate(items, manual = false) {
  guard(
    Array.isArray(items) &&
      items.length &&
      ['previous', 'file'].every((k) => new Set(items.map((item) => item[k])).size === items.length),
    '同一份审片记录只能选一个位置',
  )
  const assets = require('./relocated-assets.cjs')
  return catalog((db) => {
    const lookup = db.prepare('SELECT * FROM projects WHERE file=?')
    function verify(item) {
      const { previous, file } = item,
        old = lookup.get(previous)
      guard(old && displaced(old), '原审片记录位置已变化，请刷新列表')
      guard(
        path.isAbsolute(file) && file.endsWith('.acut') && fs.lstatSync(file).isFile(),
        '请选择审片记录（.acut）',
      )
      return readProject(file, (project, rev, identity) => {
        guard(
          (manual && !old.identity) || match(old, project, rev, identity),
          '所选文件与原审片记录不匹配或缺少历史，请重新选择',
        )
        guard(
          manual ||
            (identity === item.identity && rev === item.rev && checkpoint(project, rev) === item.checkpoint),
          '审片记录已变化，请重新查找',
        )
        const dest = lookup.get(file)
        guard(!dest || dest.identity === identity, '新位置已登记其他审片记录')
        return identity
      })
    }
    // Do potentially expensive media hashing outside the catalog write lock.
    const prepared = items.map((item) => {
      const identity = verify(item),
        row = summary(item.file)
      guard(row.identity === identity, '审片记录已变化，请重新查找')
      return { item, row, mapping: assets.prepare(item.previous, item.file, identity) }
    })
    return write(db, () => {
      for (const { item, row, mapping } of prepared) {
        guard(verify(item) === row.identity, '审片记录已变化，请重新查找')
        assets.remember(db, row.identity, item.previous, item.file, mapping)
        db.prepare('DELETE FROM projects WHERE file=?').run(item.previous)
        db.prepare('UPDATE submissions SET file=? WHERE file=?').run(item.file, item.previous)
        put(db, row)
      }
      return prepared.length
    })
  })
}
function remember(file) {
  if (!file?.endsWith('.acut')) return
  try {
    if (!catalog((db) => db.prepare('SELECT 1 FROM projects WHERE file=?').get(file))) register(file)
  } catch {
    catalog((db) => db.prepare('INSERT OR IGNORE INTO projects(file) VALUES(?)').run(file))
  }
}
function projects() {
  return catalog((db) =>
    db
      .prepare('SELECT * FROM projects')
      .all()
      .map((r) => {
        try {
          const row = summary(r.file)
          guard(!r.identity || r.identity === row.identity, '路径已被其他审片记录占用')
          const json = JSON.stringify(row)
          if (r.summary !== json)
            db.prepare('UPDATE projects SET summary=?,identity=? WHERE file=?').run(
              json,
              row.identity,
              r.file,
            )
          const seen =
            row.submissionRev && db.prepare('SELECT rev FROM opened WHERE identity=?').get(row.identity)
          const approval = conclusion(db, row)
          return {
            ...row,
            approval,
            unread: !approval?.approved && !!row.submissionRev && (seen?.rev || 0) < row.submissionRev,
          }
        } catch (e) {
          const previous = JSON.parse(r.summary || '{}')
          return {
            ...previous,
            approval: previous.approvalKey ? conclusion(db, previous) : undefined,
            file: r.file,
            unavailable: e.message,
            name: JSON.parse(r.summary || '{}').name || path.basename(r.file, '.acut'),
          }
        }
      })
      .sort(
        (a, b) =>
          Number(!!a.approval?.approved) - Number(!!b.approval?.approved) ||
          Number(!!b.unread) - Number(!!a.unread) ||
          String((b.unread ? b.submittedAt : b.updated) || '').localeCompare(
            (a.unread ? a.submittedAt : a.updated) || '',
          ) ||
          a.file.localeCompare(b.file),
      ),
  )
}
function conclusion(db, row) {
  return db
    .prepare(
      'SELECT seq,approved,actor,at,remaining FROM approvals WHERE identity=? AND cut=? ORDER BY seq DESC LIMIT 1',
    )
    .get(row.identity, row.approvalKey)
}
function approval(file) {
  return readProject(file, (project, rev, identity) => {
    const state = store.read(project, rev, { relocate: false })
    const approvalKey = hash([state.cutNumber || 0, state.assets[state.reviewMovie]?.sha || state.clips])
    return { identity, rev, approval: catalog((db) => conclusion(db, { identity, approvalKey })) }
  })
}
function decide(file, request) {
  return catalog((db) =>
    write(db, () => {
      const row = summary(file)
      guard(
        request.identity === row.identity &&
          request.rev === row.rev &&
          request.seq === (conclusion(db, row)?.seq || 0),
        '片子或验收状态已更新，请刷新列表',
      )
      guard(typeof request.approved === 'boolean' && request.actor?.trim(), '验收资料不完整')
      const remaining = row.pending + row.review
      guard(!request.approved || !remaining || remaining === request.confirmed, '请先确认未处理意见数量')
      db.prepare(
        'INSERT INTO approvals(identity,cut,rev,approved,actor,at,remaining) VALUES(?,?,?,?,?,?,?)',
      ).run(
        row.identity,
        row.approvalKey,
        row.rev,
        Number(request.approved),
        request.actor.trim(),
        new Date().toISOString(),
        remaining,
      )
      return conclusion(db, row)
    }),
  )
}
function opened(file, rev) {
  const row = summary(file)
  if (!row.submissionRev || row.submissionRev > rev) return false
  catalog((db) =>
    db
      .prepare(
        'INSERT INTO opened(identity,rev) VALUES(?,?) ON CONFLICT(identity) DO UPDATE SET rev=max(rev,excluded.rev)',
      )
      .run(row.identity, row.submissionRev),
  )
  return true
}
function history(file) {
  return readProject(file, (db) =>
    store.history(db).map((v) => {
      const state = store.read(db, v.rev),
        notes = Object.values(state.annotations)
      return {
        ...v,
        round: round(state),
        cut: state.cutNumber || null,
        submitted: state.reviewRound || 0,
        total: notes.length,
        solved: notes.filter((n) => n.status === 'resolved').length,
        review: notes.filter((n) => n.status === 'review').length,
      }
    }),
  )
}
// Collapse autosaves without changing the immutable revisions. An undo of a
// handoff can move the current round back, so group by recorded round.
function rounds(file) {
  const items = history(file)
  const identity = summary(file).identity
  const decisions = catalog((db) =>
    db
      .prepare('SELECT actor,at,rev,approved,remaining FROM approvals WHERE identity=? ORDER BY seq DESC')
      .all(identity),
  )
  const groups = new Map()
  for (const v of items.slice().reverse()) {
    const row = groups.get(v.round) || { start: v.at }
    groups.set(v.round, { ...v, start: row.start })
  }
  return {
    items,
    decisions,
    rounds: [...groups.values()].reverse().map((row, i, rows) => ({
      ...row,
      end:
        i === 0 && row.submitted < row.round
          ? null
          : i > 0 && row.submitted < row.round
            ? rows[i - 1].start
            : row.at,
      pending: row.total - row.solved - row.review,
    })),
  }
}
function receipt(row) {
  const subtitleNotice = row.subtitleCount ? '本片字幕 · ' + row.subtitleCount + ' 句' : '这次没带字幕稿'
  return {
    ...row,
    subtitleNotice,
    message: '已交审 1 条，请到审片列表打开『' + row.name + '』 · ' + subtitleNotice,
  }
}
// Reserve the request before publishing a project. A retry can recover the project even after a crash between the two database commits.
function submit(file, q) {
  if (!q.also?.length) return one(file, q)
  const { also, ...first } = q,
    queue = [{ ...first, project: file }, ...also]
  guard(new Set(queue.map((x) => x.requestId)).size === queue.length, '同批每条成片需要独立的 requestId')
  const results = [],
    failed = []
  for (const { project, ...item } of queue) {
    try {
      results.push(one(project, item))
    } catch (e) {
      failed.push({ project, requestId: item.requestId, error: e.message })
    }
  }
  return {
    total: queue.length,
    count: results.length,
    results,
    failed,
    message:
      '已交审 ' +
      results.length +
      ' 条' +
      (results.length ? '，请到审片列表打开' + results.map((r) => '『' + r.name + '』').join('、') : '') +
      (failed.length ? '，另有 ' + failed.length + ' 条失败' : '') +
      (results.some((r) => !r.subtitleCount)
        ? '。这次没带字幕稿：' +
          results
            .filter((r) => !r.subtitleCount)
            .map((r) => r.name)
            .join('、')
        : ''),
  }
}
function one(file, q) {
  const source = path.resolve(q.movie)
  if (q.noSubtitles)
    guard(
      q.mediaSha && !q.subtitles && !q.manifest && !q.attachSubtitles,
      '无稿交审必须带成片指纹，不能同时指定字幕或清单',
    )
  if (q.attachSubtitles)
    guard(
      q.base && q.mediaSha && q.subtitles && !q.replies?.length,
      '补交字幕需要 base、mediaSha、subtitles，不能同时回写批注',
    )
  guard(
    path.isAbsolute(file) && file.endsWith('.acut') && q.requestId?.trim(),
    '需要工程绝对路径和唯一交审编号',
  )
  const sig = hash([
    file,
    source,
    q.name || '',
    q.base || null,
    ...(q.manifest ? [q.manifest] : []),
    ...(q.mediaSha ? [q.mediaSha] : []),
    ...(q.attachSubtitles ? ['attachSubtitles'] : []),
    ...(q.noSubtitles ? ['noSubtitles'] : []),
    ...(q.subtitles || q.replies ? [q.subtitles || null, q.replies || []] : []),
  ])
  const prior = (db) => db.prepare('SELECT * FROM submissions WHERE id=?').get(q.requestId)
  const retry = (r) => {
    guard(r.signature === sig, '同一个 requestId 不能用于不同的交审内容')
    if (r.result) return receipt({ ...JSON.parse(r.result), project: r.file, reused: true })
  }
  const old = catalog(prior)
  if (old?.result) return retry(old)
  if (old) retry(old)
  const media = inspect(source)
  guard(media.type === 'video' && media.duration > 0, '请在成片保存完整后再交审')
  guard(online(media), '成片仍在变化，请保存完成后用原 requestId 重试')
  if (q.noSubtitles) guard(media.sha === q.mediaSha, '无稿交审与成片指纹不一致')
  const supplied = q.noSubtitles ? undefined : require('./subtitles.cjs').delivery(file, media, q)
  const isNew = q.base == null
  return catalog((db) => {
    const target = write(db, () => {
      const r = prior(db)
      if (r) {
        retry(r)
        return r.file
      }
      let dest = file
      if (isNew) {
        const stem = path.basename(file, '.acut')
        for (
          let i = 2;
          fs.existsSync(dest) ||
          fs.existsSync(dest + '.review') ||
          fs.existsSync(dest + '.cache') ||
          db
            .prepare('SELECT 1 FROM submissions WHERE file=? UNION SELECT 1 FROM projects WHERE file=?')
            .get(dest, dest);
          i++
        )
          dest = path.join(path.dirname(file), stem + ' (' + i + ').acut')
      } else guard(fs.existsSync(file), '指定的原工程不存在')
      db.prepare('INSERT INTO submissions(id,signature,file) VALUES(?,?,?)').run(q.requestId, sig, dest)
      return dest
    })
    return write(db, () => {
      const item = prior(db)
      if (item.result) return retry(item)
      const suffix = path.basename(target, '.acut').slice(path.basename(file, '.acut').length)
      const stem = q.name || path.basename(file, '.acut')
      let name = stem + (isNew ? suffix : '')
      if (isNew) {
        const used = new Set(
          db
            .prepare('SELECT summary FROM projects WHERE summary IS NOT NULL')
            .all()
            .map((r) => JSON.parse(r.summary).name),
        )
        for (let number = 2; used.has(name); number++) name = stem + ' (' + number + ')'
      }
      const existing = fs.existsSync(target)
        ? readProject(target, (db) =>
            db
              .prepare("SELECT rev FROM versions WHERE author='Agent' AND note=? ORDER BY rev LIMIT 1")
              .get((q.attachSubtitles ? '补交字幕 · ' : '交审 · ') + q.requestId),
          )
        : null
      if (!existing) {
        const { run } = require('./core.cjs')
        guard(online(media), '成片在提交期间发生变化')
        const registered = db.prepare('SELECT identity FROM projects WHERE file=?').get(target)
        if (!isNew && registered?.identity)
          guard(summary(target).identity === registered.identity, '路径已被其他审片记录占用，不能追加新版')
        if (isNew) {
          guard(!fs.existsSync(target), '预留路径被占用，未覆盖任何文件')
          const tmp = path.join(path.dirname(target), '.acut-' + randomUUID() + '.tmp')
          try {
            run(
              tmp,
              {
                action: 'create',
                name,
                movie: source,
                inspected: media,
                noSubtitles: q.noSubtitles,
                subtitles: supplied,
                replies: q.replies,
                requestId: q.requestId,
              },
              'Agent',
            )
            fs.linkSync(tmp, target)
          } finally {
            fs.rmSync(tmp, { force: true })
          }
        } else
          run(
            target,
            {
              action: q.attachSubtitles ? 'reviewAttachSubtitles' : 'reviewReplace',
              movie: source,
              inspected: media,
              noSubtitles: q.noSubtitles,
              subtitles: supplied,
              replies: q.replies,
              base: q.base,
              requestId: q.requestId,
              note: (q.attachSubtitles ? '补交字幕 · ' : '交审 · ') + q.requestId,
            },
            'Agent',
          )
      }
      const row = summary(target)
      put(db, row)
      const result = {
        identity: row.identity,
        subtitleCount: row.subtitleCount,
        project: target,
        name: row.name,
        requestId: q.requestId,
        rev: existing?.rev || row.rev,
        round: row.round,
        source: row.source,
        reused: false,
      }
      db.prepare('UPDATE submissions SET result=? WHERE id=?').run(JSON.stringify(result), q.requestId)
      return receipt(result)
    })
  })
}
function recover(file, rev, destination) {
  guard(Number.isSafeInteger(rev) && rev > 0 && destination.endsWith('.acut'), '无效修订或路径')
  guard(
    !fs.existsSync(destination) &&
      !fs.existsSync(destination + '.review') &&
      !fs.existsSync(destination + '.cache'),
    '目标已存在，请选择其它名称',
  )
  // Recreate the selected point as a separate project. The source ledger is read-only.
  const state = readProject(file, (db) => store.read(db, rev))
  state.name = path.basename(destination, '.acut')
  state.undo = []
  state.redo = []
  const folder = fs.mkdtempSync(path.join(path.dirname(destination), '.review-copy-'))
  const tmp = path.join(folder, 'copy.acut')
  const evidence = destination + '.review'
  let made = false
  try {
    const db = store.open(tmp, true)
    try {
      store.save(db, 0, null, state, 'human', '从修订 #' + rev + ' 恢复的副本')
    } finally {
      db.close()
    }
    for (const n of Object.values(state.annotations)) {
      if (!n.capture) continue
      guard(/^[a-f0-9-]{36}$/.test(n.capture), '不正确的批注图片编号')
      if (!made) {
        fs.mkdirSync(evidence, { mode: 0o700 })
        made = true
      }
      const from = require('./relocated-assets.cjs').frameDir(file, n.capture)
      const to = path.join(evidence, 'frames', n.capture)
      fs.mkdirSync(to, { recursive: true })
      for (const img of ['original.jpg', 'marked.jpg', 'thumb.jpg'])
        fs.copyFileSync(path.join(from, img), path.join(to, img))
    }
    fs.linkSync(tmp, destination)
  } catch (e) {
    if (made) fs.rmSync(evidence, { recursive: true, force: true })
    throw e
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
  register(destination)
  return destination
}
module.exports = {
  approval,
  discover,
  relocate,
  decide,
  recover,
  opened,
  rounds,
  submit,
  register,
  remember,
  projects,
  history,
  summary,
}
