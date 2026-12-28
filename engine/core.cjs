const store = require('./store.cjs')
const { sizes, rates, canvas, changeFormat } = require('./format.cjs')
const { check, tracks, names, rules, labels, list } = require('./checks.cjs')
const { inspect, guard, hash } = require('./media.cjs')
const valid = (x) =>
  typeof x === 'string' &&
  /^[\w\u4e00-\u9fff][\w.@\u4e00-\u9fff -]{0,95}$/.test(x) &&
  !(x in Object.prototype)
function empty(name, { fps = 25, ratio, width, height }) {
  guard(rates.includes(fps), '帧率不支持')
  return {
    name,
    fps,
    canvas: canvas(ratio, width, height),
    annotations: {},
    script: '',
    clips: {},
    assets: {},
    plans: {},
    components: {},
    locks: {},
    offers: {},
    bindings: {},
    waivers: {},
    undo: [],
    redo: [],
  }
}
function sync(s, c) {
  if (c.track !== 'fx') return
  const id = c.id + '.s'
  delete s.clips[id]
  if (!c.sound) return
  const allowed = names(s, c)
  if (c.component) guard(allowed.length, '新组件配声需先人工确认')
  const name = c.voice || allowed[0]
  guard(allowed.includes(name), '不允许的配声，应为 ' + allowed.join(' 或 '))
  s.clips[id] = {
    id,
    track: 'sound',
    start: c.start,
    end: c.end,
    parent: c.id,
    lane: c.lane ?? 1,
    name,
    asset: s.bindings[name]?.asset,
    offset: 0,
    volume: c.volume ?? 0.32,
  }
}
function validate(s, c) {
  guard(Number.isSafeInteger(c.lane ?? 1) && (c.lane ?? 1) >= 1 && (c.lane ?? 1) <= 128, '轨道层号无效')
  guard(c.track !== 'main' || (c.lane ?? 1) === 1, 'A-roll 只允许一条轨道')
  guard(tracks.includes(c.track) && valid(c.id), '无效的轨道或编号')
  guard(
    [c.start, c.end, c.offset].every((n) => Number.isSafeInteger(n) && n >= 0) &&
      c.end > c.start &&
      c.end <= s.fps * 86400,
    '时间需为非负整数帧，终点必须晚于起点',
  )
  if (c.volume != null) guard(Number.isFinite(c.volume) && c.volume >= 0 && c.volume <= 3, '音量越界')
  if (c.track === 'fx') {
    guard(
      c.component
        ? valid(c.component) && s.components[c.component]?.name === c.effect
        : [
            '向右划动',
            '向上露出',
            '文字渐显',
            '缩小',
            '生长',
            '站起',
            '打字光标',
            '日出',
            '向左露出',
          ].includes(c.effect),
      '动效尚未实现，请先注册组件',
    )
    for (const key of ['x', 'y', 'size'])
      if (c[key] != null)
        guard(
          Number.isFinite(c[key]) && c[key] >= 0 && c[key] <= { x: 1920, y: 1080, size: 600 }[key],
          '文字参数越界',
        )
    guard(Number.isFinite(c.dx ?? 48) && Math.abs(c.dx ?? 48) <= 1920, '位移越界')
    if (c.component) require('./scene.cjs').evaluate(s.components[c.component], c, 0)
  }
  guard(
    !(s.reviewMovie && c.track === 'sub'),
    '独立成片的校对文字请用 subtitles 随片提交，不可添加画面字幕轨',
  )
  if (c.track === 'sub' || (c.track === 'fx' && !c.component))
    guard(typeof c.text === 'string' && c.text.trim(), '缺少文字')
  if (['main', 'sound', 'broll', 'music'].includes(c.track)) {
    const a = s.assets[c.asset]
    guard(
      a && (c.track === 'main' ? a.type === 'video' : c.track === 'broll' ? a.type !== 'audio' : a.audio),
      '请选择对应轨道的有效素材',
    )
  }
}
function approvalState(s, request) {
  const { op, id } = request
  if (op === 'format') return hash([s.canvas, s.fps, s.clips, s.annotations, s.plans])
  if (op === 'waive') return hash(check(s).issues.find((i) => i.code === request.code) ?? null)
  if (op === 'bind') return hash([s.bindings, s.assets[request.asset]?.sha, s.components[request.component]])
  if (op === 'accept' || op === 'reject') return hash(s.offers[id] ?? null)
  return hash([s.clips[id], s.locks[id]])
}
function apply(s, o, human, rev) {
  const { id, op } = o,
    old = s.clips[id]
  if (id != null) guard(valid(id), '无效编号')
  function humanOnly() {
    guard(human, '需要人工明确操作')
  }
  switch (op) {
    case 'format':
      humanOnly()
      changeFormat(s, o)
      break
    case 'reviewSubmit':
      humanOnly()
      guard((o.ids ?? Object.keys(s.annotations)).length || o.tokens?.length, '尚无可交接意见')
      if (o.tokens?.length) {
        s.sentProof = { ...s.sentProof }
        for (const key of o.tokens) {
          guard(/^[a-f0-9]{64}$/.test(key), '校对稿标识无效')
          s.sentProof[key] = rev
        }
      }
      s.reviewRound = require('./review.cjs').round(s)
      for (const n of Object.values(s.annotations))
        if (['open', 'back'].includes(n.status) && (!o.ids || o.ids.includes(n.id))) {
          n.status = 'sent'
          n.round = s.reviewRound
        }
      break
    case 'annotate':
    case 'respond':
    case 'removeNote':
    case 'noteStatus':
      guard(valid(id), '批注编号无效')
      require('./annotations.cjs').update(s, o, human, rev)
      break
    case 'asset': {
      const data = inspect(o.file)
      if (o.relink) {
        guard(s.assets[id]?.sha === data.sha, '重连内容不同，请新增素材进行替换')
      } else {
        guard(!s.assets[id] && id, '缺少编号或素材编号重复')
        guard(!Object.values(s.assets).some((a) => a.sha === data.sha), '素材已经登记')
      }
      s.assets[id] = { ...data, id, source: o.source || s.assets[id]?.source || data.file }
      break
    }
    case 'component': {
      const spec = o.spec,
        key = spec.name + '@' + spec.version
      guard(
        valid(key) &&
          valid(spec.name) &&
          !Object.hasOwn(rules, spec.name) &&
          spec.version &&
          !s.components[key],
        '组件版本无效或已存在',
      )
      require('./scene.cjs').evaluate(spec, { params: {} }, 0)
      s.components[key] = spec
      break
    }
    case 'bind': {
      humanOnly()
      guard(
        s.assets[o.asset]?.audio &&
          o.evidence?.trim() &&
          (valid(o.name) || Object.values(rules).flat().includes(o.name)),
        '配声缺少文件或确认依据',
      )
      if (o.component) {
        guard(s.components[o.component], '请指定已经注册的组件')
        s.bindings[o.component] = { names: [o.name], evidence: o.evidence }
      } else guard(Object.values(rules).flat().includes(o.name), '未确认的音效名')
      s.bindings[o.name] = { asset: o.asset, evidence: o.evidence }
      for (const c of list(s).filter(
        (x) => x.track === 'fx' && x.sound && (x.voice || names(s, x)[0]) === o.name,
      )) {
        sync(s, c)
        s.locks[c.id] = rev
      }
      break
    }
    case 'script':
      guard(typeof o.text === 'string', '逐字稿须为文本')
      s.script = o.text
      break
    case 'plan':
      guard(
        id &&
          o.text?.trim() &&
          o.effect &&
          Number.isInteger(o.start) &&
          o.start >= 0 &&
          typeof o.sound === 'boolean',
        '方案缺少编号、锚点、文字、动效或配声选择',
      )
      guard(!s.plans[id], '已有方案需保留，不能覆盖')
      s.plans[id] = { id, start: o.start, text: o.text, effect: o.effect, sound: o.sound }
      break
    case 'add':
    case 'edit': {
      guard(id && !id.endsWith('.s') && (op === 'add' ? !old : !!old), '片段不存在或编号重复')
      guard(!old?.parent && !o.data.parent, '请修改所属动效')
      const c = { offset: 0, ...old, ...o.data, id }
      if (c.component && s.components[c.component] && o.data.effect == null)
        c.effect = s.components[c.component].name
      guard(!old || c.track === old.track, '不能直接改变轨道')
      validate(s, c)
      s.clips[id] = c
      sync(s, c)
      if (human) s.locks[id] = rev
      break
    }
    case 'split': {
      guard(
        old &&
          ['main', 'music', 'broll'].includes(old.track) &&
          o.frame > old.start &&
          o.frame < old.end &&
          valid(o.next) &&
          !o.next.endsWith('.s') &&
          !s.clips[o.next] &&
          !s.locks[o.next],
        '无法分割',
      )
      const next = { ...old, id: o.next, start: o.frame, offset: old.offset + o.frame - old.start }
      validate(s, next)
      old.end = o.frame
      s.clips[o.next] = next
      if (human) s.locks[id] = s.locks[o.next] = rev
      break
    }
    case 'delete':
      guard(old && !old.parent, '请删除所属动效或取消配声')
      delete s.clips[id]
      delete s.clips[id + '.s']
      if (human) s.locks[id] = rev
      break
    case 'lock':
      humanOnly()
      guard(old && !old.parent, '请锁定所属片段')
      s.locks[id] = rev
      break
    case 'unlock':
      humanOnly()
      guard(s.locks[id], '没有对应的人工锁')
      delete s.locks[id]
      break
    case 'waive': {
      humanOnly()
      const i = check(s).issues.find((i) => i.code === o.code && i.level === 'error' && !i.waiver)
      guard(i && o.reason?.trim() && o.by?.trim(), '请提供有效问题、豁免人和原因')
      s.waivers[o.code] = {
        by: o.by,
        reason: o.reason,
        rev,
        signature: i.signature,
        id: i.id,
        start: i.start,
        rule: i.rule,
      }
      break
    }
    case 'accept':
    case 'reject': {
      humanOnly()
      const offer = s.offers[id]
      guard(offer, '候选不存在')
      if (op === 'accept') {
        guard(!offer.sourceFps || offer.sourceFps === s.fps, '候选基于旧帧率，请按当前帧率重新提出')
        if (offer.request)
          guard(offer.fingerprint === approvalState(s, offer.request), '确认请求已过期，请重新提出')
        guard(
          offer.targets.every(([key, value]) => hash(s.clips[key] ?? null) === value),
          '候选已过期，需重新提出',
        )
        for (const act of offer.ops)
          apply(s, act.op === 'waive' ? { ...act, by: 'Acut 桌面用户' } : act, true, rev)
      }
      delete s.offers[id]
      break
    }
    default:
      throw Error('未知操作 ' + op)
  }
}
function snapshot(db, rev = store.head(db)) {
  const state = store.read(db, rev)
  return {
    identity: store.identity(db),
    state,
    rev,
    head: store.head(db),
    round: require('./review.cjs').round(state),
    history: store.history(db),
    formats: { sizes, rates },
    report: check(state),
    rules,
    labels,
    tracks,
  }
}
function run(file, q, author = 'AI') {
  const create = q.action === 'create'
  const initial = create ? empty(q.name || '新工程', q) : null
  if (create && q.movie && ['human', 'Agent'].includes(author))
    require('./review.cjs').movie(initial, q.movie, 1, q.inspected)
  if (create && q.movie && initial.reviewMovie) require('./subtitles.cjs').assign(initial, q, 1)
  const db = store.open(file, create)
  try {
    if (create) {
      store.save(db, 0, null, initial, author, author === 'Agent' ? '交审 · ' + q.requestId : '新建工程')
      return snapshot(db)
    }
    const head = store.head(db)
    if (q.action === 'head') return head
    if (q.action === 'show') return snapshot(db, q.rev ?? head)
    if (q.action === 'annotations') {
      const rev = q.rev ?? head
      const data = store.read(db, rev)
      return require('./review.cjs').query(file, data, rev, q)
    }
    if (q.action === 'check') return check(store.read(db, q.rev ?? head), true)
    if (q.action === 'select') {
      const state = store.read(db, q.rev ?? head),
        c = state.clips[q.id]
      guard(valid(q.id) && c, '片段不存在')
      return { clip: c, pair: state.clips[c.parent || q.id + '.s'], plan: state.plans[c.parent || q.id] }
    }
    guard(q.base === head, '版本已更新，请重新读取后再提交 (base=' + head + ')')
    if (q.action === 'reviewRestore') {
      require('./review-history.cjs').restore(db, head, q, author === 'human')
      return snapshot(db)
    }
    const human = author === 'human',
      old = store.read(db, head)
    let state = structuredClone(old),
      note = q.note || q.action
    let imported = 0,
      skipped = []
    if (q.action === 'reviewAttachSubtitles') {
      const movie = state.assets[state.reviewMovie]
      guard(author === 'Agent' && movie && movie.sha === q.inspected?.sha, '补交字幕与当前成片指纹不一致')
      guard(!state.subtitleTrack?.rows?.length, '当前版已有字幕稿，不能覆盖')
      require('./subtitles.cjs').assign(state, q, head + 1)
      guard(state.subtitleTrack?.rows.length, '补交失败：这次没带字幕稿')
    } else if (q.action === 'reviewReplace') {
      guard(human || author === 'Agent', '请使用交审接口')
      require('./review.cjs').movie(state, q.movie, head + 1, q.inspected)
      require('./subtitles.cjs').assign(state, q, head + 1)
      require('./review-location.cjs').suggest(file, old, state)
      state.undo.push(head)
      state.redo = []
    } else if (q.action === 'importMedia') {
      guard(human && Array.isArray(q.files), '仅支持本机素材选择')
      const known = new Map(Object.values(state.assets).map((a) => [a.sha, a]))
      for (const file of q.files) {
        let data
        try {
          data = inspect(file)
        } catch {
          if (file === q.primary) throw Error('无法读取所选 A-roll')
          skipped.push(require('node:path').basename(file) + ' · 无法读取媒体')
          continue
        }
        let asset = known.get(data.sha)
        if (asset) skipped.push(data.name + ' · 已在素材库')
        else {
          asset = { ...data, id: require('node:crypto').randomUUID(), source: data.file }
          known.set(asset.sha, asset)
          state.assets[asset.id] = asset
          imported++
        }
        if (file === q.primary) {
          guard(!require('./checks.cjs').length(state), '当前工程已有 A-roll')
          apply(
            state,
            {
              op: 'add',
              id: require('node:crypto').randomUUID(),
              data: { track: 'main', asset: asset.id, start: 0, end: Math.round(asset.duration * state.fps) },
            },
            true,
            head + 1,
          )
        }
      }
      if (!imported && !q.primary) return { ...snapshot(db, head), imported, skipped }
      state.undo.push(head)
      state.redo = []
    } else if (q.action === 'propose') {
      const request = require('./external.cjs').parse('propose', {
        project: file,
        base: head,
        note: q.note,
        request: q.request,
      }).q.request
      if (['accept', 'reject'].includes(request.op))
        guard(!old.offers[request.id]?.request, '不能嵌套人工申请')
      apply(structuredClone(old), { ...request, by: 'Acut 桌面用户' }, true, head + 1)
      state.offers['r' + (head + 1)] = {
        note: q.note,
        targets: [],
        ops: [request],
        request,
        fingerprint: approvalState(old, request),
      }
      state.undo.push(head)
      state.undo = state.undo.slice(-120)
      state.redo = []
      note = '请人工确认 · ' + q.note
    } else if (['undo', 'redo'].includes(q.action)) {
      const undo = q.action === 'undo',
        stack = undo ? state.undo : state.redo,
        target = stack.pop()
      guard(target, '无可撤销或重做的修改')
      const restored = store.read(db, target)
      if (!human)
        guard(
          !store.history(db).some((row) => row.rev >= (undo ? target + 1 : target) && row.author !== 'AI') &&
            hash(old.locks) === hash(restored.locks) &&
            hash(old.bindings) === hash(restored.bindings) &&
            Object.keys(old.locks).every(
              (k) => hash(old.clips[k] ?? null) === hash(restored.clips[k] ?? null),
            ) &&
            hash(old.waivers) === hash(restored.waivers),
          'AI 不能撤回人工确认',
        )
      ;(undo ? state.redo : state.undo).push(head)
      state = { ...restored, undo: state.undo, redo: state.redo }
      note = (undo ? '撤销' : '重做') + ' · 恢复 v' + target
    } else {
      guard(q.action === 'apply' && Array.isArray(q.ops) && q.ops.length, '缺少编辑操作')
      if (!human)
        guard(
          !q.ops.some((o) => ['accept', 'reject', 'lock', 'unlock', 'waive', 'bind'].includes(o.op)),
          '需要人工明确操作',
        )
      const ids = q.ops.filter((o) => ['add', 'edit', 'delete', 'split'].includes(o.op)).map((o) => o.id)
      const conflicts = new Set(ids.filter((id) => old.locks[id] || old.locks[old.clips[id]?.parent]))
      // Each operation sees the results of earlier edits in this batch.
      for (const o of q.ops) {
        if (human && o.op === 'annotate' && o.images)
          o.capture = require('./review.cjs').saveShots(file, o.images)
        apply(state, o, human, head + 1)
        if (human || !['add', 'edit'].includes(o.op)) continue
        const incoming = state.clips[o.id]
        for (const k of Object.keys(old.locks)) {
          const l = old.clips[k]
          if (
            l &&
            l.track === incoming.track &&
            !!l.component === !!incoming.component &&
            incoming.start < l.end &&
            incoming.end > l.start
          )
            conflicts.add(k)
        }
      }
      if (!human && conflicts.size) {
        guard(
          q.ops.every((o) => ['add', 'edit', 'delete', 'split', 'respond'].includes(o.op)),
          '包含已锁定片段，请拆分批次',
        )
        state = structuredClone(old)
        state.offers['r' + (head + 1)] = {
          ops: q.ops,
          targets: [...new Set([...ids, ...conflicts])].map((k) => [k, hash(old.clips[k] ?? null)]),
          conflicts: [...conflicts],
          note,
        }
        note = '候选 · 未替换 ' + [...conflicts].join('、')
      }
      state.undo.push(head)
      state.undo = state.undo.slice(-120)
      state.redo = []
    }
    store.save(db, head, old, state, author, note)
    const result = snapshot(db, head + 1)
    if (human && q.action === 'apply' && q.ops.length === 1 && q.ops[0].op === 'annotate') {
      result.savedAnnotation = require('./review.cjs').query(file, state, head + 1, {
        id: q.ops[0].id,
      }).annotations[0]
    }
    return q.action === 'importMedia' ? { ...result, imported, skipped } : result
  } finally {
    db.close()
  }
}
module.exports = { run }
