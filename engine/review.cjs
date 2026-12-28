const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const store = require('./store.cjs')
const { guard, ffmpeg, inspect, online, hash, probe } = require('./media.cjs')
const { length, list } = require('./checks.cjs')
const { rates, sizes } = require('./format.cjs')
const dir = (file) => file + '.review'
const order = (s) =>
  Object.values(s.annotations).sort((a, b) => a.frame - b.frame || a.id.localeCompare(b.id))
const framePaths = (file, key, state) => {
  guard(/^[a-f0-9-]{36}$/.test(key), '截图编号无效')
  const root = state
    ? require('./relocated-assets.cjs').frameDir(file, key, state)
    : path.join(dir(file), 'frames', key)
  return Object.fromEntries(['original', 'marked', 'thumb'].map((k) => [k, path.join(root, k + '.jpg')]))
}
function saveShots(file, images) {
  const key = randomUUID(),
    paths = framePaths(file, key)
  const root = path.dirname(paths.original)
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  try {
    for (const k in paths) {
      const src = images[k]
      guard(
        typeof src === 'string' && src.startsWith('data:image/jpeg;base64,') && src.length < 16000000,
        '批注图片无效',
      )
      const buf = Buffer.from(src.split(',')[1], 'base64')
      guard(buf.readUInt16BE(0) === 0xffd8 && buf.readUInt16BE(buf.length - 2) === 0xffd9, '截图不完整')
      fs.writeFileSync(paths[k], buf, { flag: 'wx', mode: 0o600 })
    }
    return key
  } catch (e) {
    fs.rmSync(root, { recursive: true, force: true })
    throw e
  }
}
function layers(s, f) {
  return list(s)
    .filter((c) => !c.disabled && c.start <= f && c.end > f)
    .map((c) => ({
      id: c.id,
      track: c.track,
      start: c.start,
      endExclusive: c.end,
      asset: c.asset,
      sourceFrame: c.asset ? f - c.start + c.offset : undefined,
      text: c.text,
      locked: !!s.locks[c.id],
      effect: c.effect,
      baseCenter: c.track === 'fx' && !c.component ? [(c.x ?? 960) / 1920, (c.y ?? 740) / 1080] : undefined,
    }))
}
function describe(file, s, n) {
  const a = n.capture ? framePaths(file, n.capture, s) : null
  const missing = a && !Object.values(a).every((p) => fs.existsSync(p))
  const arrows = n.shapes.filter((x) => x.kind === 'arrow')
  const draw = arrows.at(-1)
  const canvas = n.captureCanvas || s.canvas
  const tip = draw?.points.at(-1)
  return {
    ...n,
    images: missing ? null : a,
    sourceTimeSeconds: (n.captureFrame ?? n.originFrame) / (n.captureFps || s.fps),
    evidence: missing ? 'missing' : a ? 'saved' : 'legacy',
    ...(arrows.length
      ? {
          tipsPx: arrows.map((a) =>
            a.points.at(-1).map((x, i) => Math.round(x * (i ? canvas.height : canvas.width))),
          ),
          tipPx: tip?.map((x, i) => Math.round(x * (i ? canvas.height : canvas.width))),
        }
      : {}),
    candidates: n.captureLayers ?? layers(s, n.frame),
  }
}
function query(file, s, rev, q) {
  const all = order(s),
    items = all.filter((n) => (!q.id || n.id === q.id) && (!q.status || n.status === q.status))
  const from = q.offset || 0
  return {
    rev,
    fps: s.fps,
    canvas: s.canvas,
    total: all.length,
    matched: items.length,
    submittedRound: s.reviewRound || 0,
    counts: all.reduce((a, n) => {
      a[n.status] = (a[n.status] || 0) + 1
      return a
    }, {}),
    annotations: items.slice(from, from + (q.limit || items.length)).map((n) => describe(file, s, n)),
  }
}
function round(s) {
  const closed = s.reviewRound || 0
  const pending = Object.values(s.annotations).some((n) => ['open', 'back'].includes(n.status))
  return Math.max(1, s.reviewCycle || 0, closed + (pending ? 1 : 0))
}
function movie(s, source, rev, inspected) {
  const previousRound = round(s)
  const prev = s.fps
  if (rev > 1) guard(isMovie(s), '仅支持在独立成片审片工程中导入新版。多轨工程请由 Agent 提交实际修改。')
  const a = inspected || inspect(source)
  guard(a.type === 'video' && a.duration > 0, '请选择有效的视频')
  guard(!s.reviewMovie || s.assets[s.reviewMovie]?.sha !== a.sha, '新版与当前视频内容相同')
  const [r, d] = (a.rate || '').split('/').map(Number),
    fps = r / d || 25
  s.fps = rates.reduce((x, y) => (Math.abs(y - fps) < Math.abs(x - fps) ? y : x))
  const [w, h] = [a.width, a.height].map((x) => 2 * Math.ceil(x / 2))
  const dist = (k) => Math.abs(Math.log(sizes[k][0][0] / sizes[k][0][1] / (w / h)))
  const ratio = Object.keys(sizes).sort((a, b) => dist(a) - dist(b))[0]
  s.canvas = { width: w, height: h, ratio }
  let asset = Object.values(s.assets).find((m) => m.sha === a.sha)
  if (!asset) {
    asset = { ...a, id: randomUUID(), source: a.file }
    s.assets[asset.id] = asset
  }
  s.reviewMovie = asset.id
  s.cutNumber = (s.cutNumber || 0) + 1
  s.reviewCycle = rev === 1 ? 1 : previousRound + 1
  const end = Math.max(1, Math.round(a.duration * s.fps))
  s.clips = { screen: { id: 'screen', track: 'main', offset: 0, asset: asset.id, start: 0, end } }
  for (const n of Object.values(s.annotations)) {
    n.frame = Math.min(end - 1, Math.round((n.frame * s.fps) / prev))
    if (n.endFrame != null)
      n.endFrame = Math.max(n.frame, Math.min(end - 1, Math.round((n.endFrame * s.fps) / prev)))
    delete n.suggestedBy
    n.locatedBy = null
    n.approximate = true
    n.locationReason = ''
    if (n.status !== 'resolved' && n.status !== 'ask')
      Object.assign(n, {
        status: 'review',
        replyRev: rev,
        response: '已导入第 ' + s.cutNumber + ' 版视频，尚未收到新版位置。',
        approximate: true,
      })
  }
}
function isMovie(s) {
  const c = s.clips.screen,
    a = s.assets[s.reviewMovie]
  return !!(
    a &&
    c &&
    c.asset === a.id &&
    c.track === 'main' &&
    !c.disabled &&
    !c.start &&
    !c.offset &&
    (c.volume ?? 1) === 1 &&
    c.end === Math.max(1, Math.round(a.duration * s.fps)) &&
    Object.keys(s.clips).length === 1 &&
    !s.locks.screen &&
    s.canvas.width === 2 * Math.ceil(a.width / 2) &&
    s.canvas.height === 2 * Math.ceil(a.height / 2)
  )
}
function batch(file, s, rev, q = {}) {
  const all = query(file, s, rev, {})
  const { tasks, conflicts, ids, tokens, captions, evidence, held } = require('./feedback.cjs').build(
    all.annotations,
    q.proof,
    s.sentProof,
    q.answers,
  )
  const base = {
    rev,
    round: round(s),
    tasks,
    conflicts,
    held,
    ids,
    tokens,
    captions,
    total: tasks.length,
    missing: evidence.filter((n) => !n.images).length,
  }
  if (conflicts.length || !tasks.length) return base
  const manifest = {
    project: file,
    version: 2,
    round: round(s),
    rev,
    fps: s.fps,
    canvas: s.canvas,
    total: tasks.length,
    coordinates: '左上角为原点，图形坐标归一化。没有标记时只遵循意见原文。',
    instructions:
      '只执行 tasks 中的最终意见。annotations 为证据，referenceOnly 仅供定位。逐个引用 ID 回写新版帧或说明无法定位的原因。',
    tasks,
    annotations: evidence,
    subtitles: captions,
  }
  const root = path.join(dir(file), 'rounds')
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  const out = path.join(root, 'r' + manifest.round + '-v' + rev + '-' + randomUUID().slice(0, 8) + '.json')
  fs.writeFileSync(out, JSON.stringify(manifest, null, 2), { flag: 'wx', mode: 0o600 })
  return { ...base, path: out }
}
function run(args, settings = {}) {
  return cp.execFileSync(ffmpeg, ['-v', 'error', '-nostdin', ...args], {
    maxBuffer: 16000000,
    timeout: 1800000,
    ...settings,
  })
}
function prepare(file, s, rev, notify) {
  return require('./cache.cjs').use(file + '.cache', (cache) => cachedReview(file, s, rev, notify, cache))
}
function cacheId(
  s,
  active = new Set(
    list(s)
      .filter((c) => !c.disabled && c.asset)
      .map((c) => c.asset),
  ),
) {
  return hash(['screen-v1', s.canvas, s.fps, s.clips, s.components, [...active].map((k) => s.assets[k].sha)])
}
function cachedReview(file, s, rev, notify, cache) {
  const total = length(s)
  guard(total, '工程没有可审画面，请返回列表导入成片。')
  const active = new Set(
    list(s)
      .filter((c) => !c.disabled && c.asset)
      .map((c) => c.asset),
  )
  const offline = [...active].filter((k) => !s.assets[k] || !online(s.assets[k]))
  guard(!offline.length, '素材离线，请恢复源文件或从工程列表重新定位成片。')
  const id = cacheId(s, active)
  const dest = path.join(cache, 'review-' + id + '.mp4')
  const bare = isMovie(s)
  if (!fs.existsSync(dest)) {
    const tmp = path.join(cache, randomUUID() + '.mp4')
    try {
      if (bare) {
        const a = s.assets[s.reviewMovie]
        const vf =
          'fps=' +
          s.fps +
          ',scale=min(1920\\,iw):min(1920\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,tpad=stop_mode=clone:stop_duration=0.2'
        run([
          '-i',
          a.file,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-vf',
          vf,
          '-c:v',
          'libx264',
          '-crf',
          '17',
          '-preset',
          'veryfast',
          '-g',
          String(s.fps),
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-t',
          String(total / s.fps),
          '-movflags',
          '+faststart',
          tmp,
        ])
      } else require('./render.cjs').render(file, { action: 'screening', rev, output: tmp }, notify)
      const info = probe(tmp)
      guard(info.width && Math.abs(info.duration - total / s.fps) < 0.12, '审片代理校验失败')
      fs.renameSync(tmp, dest)
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }
  const strip = dest + '.jpg'
  if (!fs.existsSync(strip)) {
    const step = Math.max(1, Math.floor(total / 18))
    const temp = path.join(cache, randomUUID() + '.jpg')
    try {
      run([
        '-i',
        dest,
        '-vf',
        'select=not(mod(n\\,' +
          step +
          ')),scale=160:90:force_original_aspect_ratio=increase,crop=160:90,tile=18x1',
        '-frames:v',
        '1',
        '-q:v',
        '4',
        temp,
      ])
      if (fs.existsSync(temp)) fs.renameSync(temp, strip)
    } catch {
    } finally {
      fs.rmSync(temp, { force: true })
    }
  }
  require('./cache.cjs').touch([dest, strip])
  return {
    url: pathToFileURL(dest).href,
    strip: fs.existsSync(strip) ? pathToFileURL(strip).href : null,
    total,
    bare,
    id,
  }
}
function request(file, q, notify) {
  const db = store.open(file)
  try {
    const rev = q.rev ?? store.head(db),
      s = store.read(db, rev)
    if (q.action === 'reviewBatch') {
      guard(rev === store.head(db), '工程已更新，请刷新后交接')
      return batch(file, s, rev, q)
    }
    if (q.action === 'reviewList') {
      const result = query(file, s, rev, {})
      const history = store.history(db)
      const origins = new Map()
      for (const n of result.annotations) {
        if (!n.originRound) {
          const key = Math.min(rev, (n.originRev ?? 0) + 1)
          if (!origins.has(key)) origins.set(key, round(store.read(db, key)))
          n.originRound = origins.get(key)
        }
        if (n.locatedBy === undefined && n.replyRev && !n.approximate && n.status !== 'ask') {
          const author = history.find((x) => x.rev === n.replyRev)?.author
          if (author === 'AI' || author === 'Agent') n.locatedBy = 'Agent'
          else if (author === 'human') n.locatedBy = 'human'
        }
      }
      return result
    }
    if (q.action === 'reviewSubtitles')
      return {
        ...require('./subtitles.cjs').lookup(file, s),
        origins: require('./relocated-assets.cjs').stateOrigins(s),
      }
    if (q.action === 'reviewImage') {
      const n = s.annotations[q.id]
      guard(n && n.capture, '无历史截图')
      const paths = framePaths(file, n.capture, s)
      guard(Object.hasOwn(paths, q.kind), '截图类型错误')
      return 'data:image/jpeg;base64,' + fs.readFileSync(paths[q.kind]).toString('base64')
    }
    const single = isMovie(s),
      playback = require('./playback.cjs')
    if (q.action === 'reviewWarm') return single ? playback.warm(s, q.force, notify) : null
    const result =
      single && ['reviewStart', 'reviewFrame'].includes(q.action)
        ? playback.start(s, q.force)
        : prepare(file, s, rev, notify)
    if (q.action === 'reviewStart') require('./cache.cjs').opened(store.identity(db))
    if (result.partial && q.action === 'reviewFrame' && q.frame >= result.available)
      throw Error('该帧还在准备，请稍后重试。')
    if (q.action === 'reviewFrame') {
      guard(Number.isSafeInteger(q.frame) && q.frame >= 0 && q.frame < result.total, '帧号超出范围')
      const data = run([
        '-ss',
        String(q.frame / s.fps),
        '-i',
        require('node:url').fileURLToPath(result.url),
        '-frames:v',
        '1',
        '-q:v',
        '2',
        '-c:v',
        'mjpeg',
        '-f',
        'image2pipe',
        '-',
      ])
      guard(data.length, '无法读取此帧')
      return 'data:image/jpeg;base64,' + data.toString('base64')
    }
    return result
  } finally {
    db.close()
  }
}
module.exports = { round, movie, isMovie, request, saveShots, query, layers, cacheId }
