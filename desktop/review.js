const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  clone = structuredClone
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const I = (n) =>
  n && lucide[n]
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      lucide[n][2]
        .map(
          ([tag, attrs]) =>
            '<' +
            tag +
            ' ' +
            Object.entries(attrs)
              .map(([k, v]) => k + '="' + v + '"')
              .join(' ') +
            '/>',
        )
        .join('') +
      '</svg>'
    : ''
const B = (a, s = '', i = '', cls = '', title = '', off = false) =>
  '<button type="button" data-act="' +
  a +
  '" class="' +
  cls +
  '" ' +
  (title ? 'data-hint="' + esc(title) + '" aria-label="' + esc(title) + '"' : '') +
  (off ? ' disabled' : '') +
  '>' +
  I(i) +
  s +
  '</button>'
const badge = (n) =>
  '<span class="status s' + esc(n.state) + '">' + esc(statuses[n.state] || '待核对') + '</span>'
const choice = (id, obj, val) =>
  '<label class="choice"><select aria-label="' +
  { sort: '批注时间排序', speed: '播放速度', scope: '批注范围', source: '审片记录来源', rf: '报告筛选' }[id] +
  '" id="' +
  id +
  '">' +
  Object.entries(obj)
    .map(([k, v]) => '<option value="' + k + '" ' + (k == val ? 'selected' : '') + '>' + v + '</option>')
    .join('') +
  '</select>' +
  I('ChevronDown') +
  '</label>'
const colors = ['#ff7047', '#ffda62', '#62d4e7'],
  statuses = {
    sent: '等 AI 回复',
    open: '待修改',
    review: '待复核',
    ask: '等你确认',
    ok: '已确认',
    back: '已打回',
  }
function notify(t) {
  let box = $('#toast')
  box.textContent = t
  box.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (box.hidden = true), 4600)
}
function add() {
  if (!prepared) return
  if (readonly || !safe()) return
  reviewActions.discard()
  pause()
  tab = 'desk'
  current = null
  sel = null
  draft = blank(frame)
  dirty = false
  selectedMark = -1
  reviewActions.endMerge()
  tool = 'move'
  visible = true
  render()
  $('#memo').focus()
}
function safe() {
  return !dirty || confirm('当前批注还没有保存，放弃这次编辑吗？')
}
function overlay(ctx, shapes, handles) {
  const k = Math.max(W, H) / 1920
  for (let s of shapes) {
    let ps = s.p.map(([x, y]) => [x * W, y * H]),
      [a, b] = ps,
      [x, y] = a
    ctx.save()
    ctx.strokeStyle = ctx.fillStyle = s.color
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.lineWidth = 6 * k
    ctx.shadowColor = '#0007'
    ctx.shadowBlur = k * 5
    if (s.type === 'rect') ctx.strokeRect(x, y, b[0] - x, b[1] - y)
    else {
      ctx.beginPath()
      ctx.moveTo(x, y)
      for (let p of ps.slice(1)) ctx.lineTo(...p)
      ctx.stroke()
      if (s.type === 'arrow') {
        let d = Math.atan2(b[1] - y, b[0] - x)
        ctx.beginPath()
        ctx.moveTo(...b)
        for (let a of [d - 0.43, d + 0.43])
          ctx.lineTo(b[0] - 39 * k * Math.cos(a), b[1] - 39 * k * Math.sin(a))
        ctx.closePath()
        ctx.fill()
      }
    }
    ctx.restore()
  }
  if (handles) outline(ctx)
}
function focusDesk() {
  if (tab === 'desk' && !modal.open && !wait.open && !prefs.isOpen())
    $('#frame')?.focus({ preventScroll: true })
}
function editTitle() {
  return current ? '编辑批注 · 第 ' + (current.originRound || 1) + ' 轮' : '新增批注'
}
function editor() {
  if (current && verification.reviewable(current) && !dirty) {
    $('#editor').innerHTML = verification.panel(current)
    return
  }
  if (readonly) {
    $('#editor').innerHTML = '<small>历史只读</small>'
    return
  }

  $('#editor').innerHTML =
    '<div class="between"><h3>' +
    editTitle() +
    '</h3><div class="flex">' +
    choice('scope', { point: '单帧', range: '时间段' }, draft.end > draft.f ? 'range' : 'point') +
    '<span id="editTime" class="time">' +
    tc(draft.f) +
    '</span></div></div>' +
    (draft.end > draft.f
      ? '<div class="flex" style="margin-top:9px"><small>结束</small><input style="min-width:50px;flex:1;accent-color:var(--accent)" type="range" id="end" aria-label="结束帧" min="' +
        (draft.f + 1) +
        '" max="' +
        (duration() - 1) +
        '" value="' +
        draft.end +
        '"><span id="endtime" class="time">' +
        tc(draft.end) +
        '</span></div>'
      : '') +
    '<textarea id="memo" rows="3" maxlength="10000" placeholder="写下修改意见 · Enter 保存 · Shift + Enter 换行" aria-label="修改意见">' +
    esc(draft.text) +
    '</textarea><div class="between"><div class="flex">' +
    B('delete', '', 'Trash2', 'icon flat', '删除批注') +
    '<small id="saved" role="status">' +
    (dirty ? '未保存' : current ? '已保存' : '草稿') +
    '</small></div><div class="flex">' +
    B('cancel', '取消', '', 'small flat') +
    B('save', '保存批注', 'Check', 'small') +
    '</div></div><div id="saveProblem" role="alert" hidden></div>'
  away()
  saveFeedback()
  $('#memo').onfocus = () => {
    if (playing) {
      pause()
      jump(frame)
    }
  }
  $('#memo').onblur = reviewActions.endMerge
  $('#memo').oninput = (e) => {
    if (playing) pause()
    const prior = reviewActions.snapshot()
    draft.text = e.target.value
    change()
    reviewActions.record(prior, 'text', true)
  }
  if ($('#end'))
    $('#end').oninput = (e) => {
      const prior = reviewActions.snapshot()
      draft.end = +e.target.value
      if (frame > draft.end) jump(draft.end)
      $('#endtime').textContent = tc(draft.end)
      change()
      reviewActions.record(prior, 'range', true)
      draw()
    }
}
function changedSince(n) {
  const shapes = n?.shapes || []
  return (
    draft.text.trim() !== (n?.text.trim() || '') ||
    draft.end !== (n?.end ?? draft.f) ||
    draft.shapes.length !== shapes.length ||
    draft.shapes.some(
      (s, i) =>
        s.type !== shapes[i].type ||
        s.color !== shapes[i].color ||
        JSON.stringify(s.p) !== JSON.stringify(shapes[i].p),
    )
  )
}
function change() {
  dirty = changedSince(current)
  saveError = ''
  saveFeedback()
}
function isFresh(n) {
  return n.state !== 'ok' && (n.originRound ?? n.round ?? 1) === snap.round
}
function timelinePins() {
  const visibleNotes = notes.filter((n) => n.state !== 'ok')
  const slots = []
  return visibleNotes
    .map((n) => {
      const fresh = isFresh(n),
        pct = (n.f / duration()) * 100
      const count = slots.filter((v) => Math.abs(v - pct) < 1.25).length
      slots.push(pct)
      const offset = fresh ? 0 : ((count % 2) - 1) * 2
      const label = '第 ' + (n.originRound || 1) + ' 轮 · ' + tc(n.f) + ' · ' + (n.text || '仅画面标记')
      return (
        '<button aria-label="' +
        esc(label) +
        '" data-hint="' +
        esc(label) +
        '" data-act="pick:' +
        encodeURIComponent(n.id) +
        '" class="pin ' +
        (fresh ? 'today' : 'remaining') +
        (n.id === sel ? ' active' : '') +
        '" style="left:clamp(5px,calc(' +
        pct +
        '% + ' +
        (count % 4) * 5 +
        'px),100% - 5px);--stagger:' +
        offset +
        'px"></button>'
      )
    })
    .join('')
}
function pinLegend() {
  return (
    '<span class="blueLine">本轮新增 ' +
    notes.filter(isFresh).length +
    '</span><span class="yellowCircle">未确认 ' +
    notes.filter((n) => !isFresh(n) && n.state !== 'ok').length +
    '</span><span>已确认 ' +
    notes.filter((n) => n.state === 'ok').length +
    ' · 已收起</span>'
  )
}
function desk() {
  $('#main').innerHTML =
    '<div class="between topline"><div class="flex"><span>' +
    (prepared.bare ? '成片 ' + snap.state.cutNumber : '多轨记录') +
    ' · 第 <span id="roundNum">' +
    snap.round +
    '</span> 轮</span><span class="divider"></span><span class="mono">' +
    W +
    ' × ' +
    H +
    '</span><span class="mono compact">' +
    F +
    ' fps</span></div><div class="flex">' +
    (readonly ? B('latest', '历史只读 · 返回最新版', 'ArrowRight', 'hot') : '') +
    (prepared.bare && !readonly ? B('replace', '导入修改后的成片', 'Film', 'flat') : '') +
    guideButton() +
    B('visible', visible ? '隐藏标记' : '显示标记', visible ? 'Eye' : 'EyeOff', 'flat') +
    '</div></div><div class="screen"><canvas id="frame" tabindex="-1" width="' +
    W +
    '" height="' +
    H +
    '" style="aspect-ratio:' +
    W +
    '/' +
    H +
    '"  aria-label="审片画面，可框选标题和拖动箭头"></canvas></div><div class="toolbar" id="toolbar"></div><div class="player"><div class="control"><div class="time"><span id="tc" class="accent"></span> / ' +
    tc(duration()) +
    '<span class="hideSmall muted" id="frameNum"></span></div><div class="flex">' +
    B('prevnote', '', 'SkipBack', 'icon flat', '上一条批注') +
    B('prev', '', 'StepBack', 'icon', '上一帧 ←') +
    B('play', '', 'Play', 'play', '播放或暂停 空格') +
    B('next', '', 'StepForward', 'icon', '下一帧 →') +
    B('nextnote', '', 'SkipForward', 'icon flat', '下一条批注') +
    '</div><div class="flex">' +
    choice('speed', { 0.5: '0.5×', 1: '1.0×', 1.5: '1.5×', 2: '2.0×' }, speed) +
    '<div class="zoomButtons flex">' +
    B('zoomOut', '', 'Minus', 'icon', '缩小预览画面') +
    '<span id="ratio" class="mono">100%</span>' +
    B('zoomIn', '', 'Plus', 'icon', '放大预览画面') +
    B('fit', '适应窗口', '', 'flat', '让预览画面适应窗口') +
    '</div>' +
    B('full', '', 'Maximize2', 'icon', '全屏预览') +
    '</div></div><div class="film" id="film" role="slider" aria-label="审片时间线" aria-valuemin="0" aria-valuemax="' +
    (duration() - 1) +
    '"><div class="ruler">' +
    Array.from(
      { length: 7 },
      (_, i) => '<span>' + tc(Math.round((i * duration()) / 6), duration() < F * 6) + '</span>',
    ).join('') +
    '</div><div id="strip">' +
    (prepared.strip ? '<img src="' + esc(prepared.strip) + '" alt="">' : '') +
    '</div><div id="pins">' +
    timelinePins() +
    '</div><div id="needle"></div></div><div id="pinLegend">' +
    pinLegend() +
    '</div></div><small id="preparation" hidden></small>'
  toolbar()
  jump(frame)
  viewport.attach()
  preview.status()
  const cv = $('#frame'),
    film = $('#film')
  let seeking = false
  function seek(e) {
    let b = film.getBoundingClientRect()
    jump(Math.floor((duration() * (e.clientX - b.left)) / b.width))
  }
  film.onpointerdown = (e) => {
    if (e.target.closest('button')) return
    seeking = true
    film.setPointerCapture(e.pointerId)
    seek(e)
  }
  film.onpointermove = (e) => {
    if (seeking) seek(e)
  }
  film.onpointercancel = film.onpointerup = () => (seeking = false)
  cv.onpointerdown = startDraw
  cv.onpointermove = dragDraw
  cv.onpointerup = cv.onpointercancel = endDraw
  cv.ondblclick = () => {
    if (tool === 'move' && !readonly && selectedMark < 0) togglePlay().catch(fail)
  }
}
function historyButtons() {
  return (
    '<div class="flex actionHistory">' +
    B('undo', '', 'Undo2', 'icon flat', '撤回上一步审阅操作') +
    B('redo', '', 'Redo2', 'icon flat', '前进到已撤回的下一步') +
    '</div>'
  )
}
function toolbar() {
  $('#toolbar').innerHTML =
    '<div class="tools">' +
    [
      ['move', '选择', 'MousePointer2', '选择标记，拖动端点或整体移动'],
      ['rect', '方框', 'Square', '拖动添加一个方框'],
      ['arrow', '箭头', 'ArrowUpRight', '拖动添加箭头，指向目标位置'],
      ['pen', '画笔', 'PenLine', '自由画线'],
    ]
      .map(([k, t, i, h]) =>
        B('tool:' + k, '<span class="toolLabel">' + t + '</span>', i, tool === k ? 'hot' : 'flat', h),
      )
      .join('') +
    '</div><div class="tools">' +
    colors
      .map((c, i) =>
        B(
          'color:' + i,
          '<i class="dot" style="--dot:' + c + '"></i>',
          '',
          'icon ' + (c === color ? 'chosen' : ''),
          ['橙红', '黄色', '青蓝'][i],
        ),
      )
      .join('') +
    '</div><div class="flex">' +
    (selectedMark >= 0 ? B('erase', '删除此笔', 'X', 'small', '删除选中标记（Delete）') : '') +
    B(
      'clear',
      '',
      'Trash2',
      'icon flat',
      '清空标记',
      !draft.shapes.length || !!(current && verification.reviewable(current)),
    ) +
    historyButtons() +
    '</div>'
  if (readonly) $('#toolbar').innerHTML = '<small>历史只读</small>' + historyButtons()
  reviewActions.buttons()
  $('#frame').style.cursor = tool === 'move' ? 'default' : 'crosshair'
}
function away() {
  const el = $('#editTime')
  if (el) {
    const time = tc(draft.f)
    if (el.textContent !== time) el.textContent = time
  }
}
function leaveFrame(at) {
  if (!draft || (at >= draft.f && at <= draft.end)) return true
  if (saving || committing || reviewActions.locked || drag) {
    holdFrame.stop()
    return false
  }
  if (dirty) {
    holdFrame.stop()
    if (!safe()) return false
    reviewActions.discard()
  }
  if (current || dirty || draft.shapes.length || draft.text || draft.f !== draft.end) {
    current = null
    sel = null
    dirty = false
    saveError = ''
    selectedMark = -1
    draft = blank(at)
    reviewActions.endMerge()
    if (tab === 'desk' && $('#toolbar')) {
      if ($('#pins')) $('#pins').innerHTML = timelinePins()
      const top = $('#list')?.scrollTop || 0
      side()
      $('#list').scrollTop = top
      toolbar()
    }
  } else {
    draft.f = at
    draft.end = at
  }
  away()
  return true
}
function point(e) {
  let b = $('#frame').getBoundingClientRect()
  return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height].map((x) =>
    Math.min(1, Math.max(0, x)),
  )
}
let selectedMark = -1
function corners(s) {
  if (s.type === 'pen') return []
  if (s.type === 'arrow') return s.p
  const [[a, b], [c, d]] = s.p
  return [
    [a, b],
    [c, d],
    [a, d],
    [c, b],
  ]
}
function bounds(points) {
  let x0 = 1,
    x1 = 0,
    y0 = 1,
    y1 = 0
  for (const [x, y] of points) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  return [x0, y0, x1, y1]
}
function outline(ctx) {
  const s = draft.shapes[selectedMark]
  if (!s) return
  const r = $('#frame').getBoundingClientRect(),
    k = W / Math.max(1, r.width)
  ctx.save()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.6 * k
  ctx.shadowBlur = 3 * k
  ctx.shadowColor = '#000'
  if (s.type !== 'arrow') {
    const [x, y, u, v] = bounds(s.p)
    ctx.setLineDash([5 * k, 4 * k])
    ctx.strokeRect(x * W - 4 * k, y * H - 4 * k, (u - x) * W + 8 * k, (v - y) * H + 8 * k)
    ctx.setLineDash([])
  }
  for (const [x, y] of corners(s)) {
    ctx.beginPath()
    ctx.arc(x * W, y * H, 5 * k, 0, Math.PI * 2)
    ctx.fillStyle = s.color
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}
function hit(p) {
  const { width: w, height: h } = $('#frame').getBoundingClientRect()
  function distance([x, y], [u, v] = [x, y]) {
    const dx = (u - x) * w,
      dy = (v - y) * h,
      a = (p[0] - x) * w,
      b = (p[1] - y) * h
    const t = Math.max(0, Math.min(1, (a * dx + b * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(a - t * dx, b - t * dy)
  }
  const marks = draft.shapes
  for (let i = marks.length - 1; i >= 0; i--) {
    const s = marks[i],
      j = corners(s).findIndex((v) => distance(v) < 10)
    if (j >= 0) return { i, j }
    if (s.type === 'rect') {
      const [x, y, u, v] = bounds(s.p)
      if (p[0] >= x - 5 / w && p[0] <= u + 5 / w && p[1] >= y - 5 / h && p[1] <= v + 5 / h)
        return { i, j: -1 }
    } else if (s.p.some((v, k) => k > 0 && distance(s.p[k - 1], v) < 8)) return { i, j: -1 }
  }
  return { i: -1, j: -1 }
}
function startDraw(e) {
  if (
    readonly ||
    reviewActions.locked ||
    committing ||
    !prepared ||
    video.seeking ||
    preview.pending(prepared) ||
    e.button !== 0 ||
    document.fullscreenElement ||
    drag
  )
    return
  pause()
  const p = point(e),
    cv = $('#frame')
  if (current && verification.reviewable(current) && tool === 'move') return
  if (tool === 'move') {
    const { i, j } = visible && draft.f === frame ? hit(p) : { i: -1, j: -1 }
    selectedMark = i
    if (i >= 0) {
      color = draft.shapes[i].color
      drag = { before: clone(draft.shapes), first: p, index: i, handle: j }
    }
  } else {
    if (frame !== draft.f || (current && verification.reviewable(current))) {
      if (!safe() || saving) return
      reviewActions.discard()
      current = null
      sel = null
      draft = blank(frame)
      reviewActions.endMerge()
      dirty = false
      side()
      $$('.pin').forEach((b) => b.classList.remove('active'))
    }
    if (!visible) flipMarks()
    selectedMark = -1
    drag = { before: clone(draft.shapes), first: p, index: draft.shapes.length }
    draft.shapes.push({ type: tool, p: [p, p], color })
  }
  if (drag) cv.setPointerCapture(e.pointerId)
  toolbar()
  draw()
}
function dragDraw(e) {
  if (!drag) return
  const p = point(e),
    { before, first, index, handle } = drag,
    s = draft.shapes[index]
  if (tool !== 'move') {
    if (tool === 'pen') s.p.push(p)
    else s.p[1] = p
  } else if (handle >= 0) {
    const original = before[index]
    if (s.type === 'arrow') s.p[handle] = p
    else s.p = [corners(original)[handle ^ 1], p]
  } else {
    const pts = before[index].p,
      [x, y, u, v] = bounds(pts)
    const dx = Math.max(-x, Math.min(1 - u, p[0] - first[0])),
      dy = Math.max(-y, Math.min(1 - v, p[1] - first[1]))
    s.p = pts.map(([a, b]) => [Math.min(1, Math.max(0, a + dx)), Math.min(1, Math.max(0, b + dy))])
  }
  draw()
}
function endDraw(e) {
  if (!drag) return
  const p = point(e),
    { before, first } = drag
  const b = $('#frame').getBoundingClientRect()
  if (
    e.type === 'pointercancel' ||
    (Math.hypot((p[0] - first[0]) * b.width, (p[1] - first[1]) * b.height) < 2 && tool !== 'pen')
  )
    draft.shapes = before
  else {
    dragDraw(e)
    const prior = reviewActions.snapshot()
    prior.draft.shapes = before
    change()
    reviewActions.record(prior, 'shape')
  }
  drag = null
  toolbar()
  draw()
}
function guideButton() {
  const on = document.body.classList.contains('guide')
  return B(
    'guide',
    on ? '隐藏安全线' : '显示安全线',
    'Scan',
    on ? 'hot' : 'flat',
    '显示或隐藏画面中的安全区参考线',
  )
}
function flipMarks() {
  visible = !visible
  selectedMark = -1
  toolbar()
  let b = $('[data-act="visible"]')
  b.dataset.hint = visible ? '隐藏标记' : '显示标记'
  b.setAttribute('aria-label', b.dataset.hint)
  b.innerHTML = I(visible ? 'Eye' : 'EyeOff') + (visible ? '隐藏标记' : '显示标记')
  draw()
}
const modal = $('#modal'),
  zoom = $('#zoom')
function show(title, html, large = false) {
  pause()
  captions.pause()
  $('#mtitle').textContent = title
  $('#content').innerHTML = html
  modal.className = large ? 'large' : ''
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function tools(act, k) {
  if (drag || readonly) return
  if (act === 'tool') {
    pause()
    selectedMark = -1
    tool = k
    if (!visible) flipMarks()
    toolbar()
    draw()
    if (tool === 'arrow') notify('拖出箭头，尖端表示目标位置')
    return
  }
  if (act === 'erase') {
    if (selectedMark < 0) return
    const prior = reviewActions.snapshot()
    draft.shapes.splice(selectedMark, 1)
    selectedMark = -1
    change()
    reviewActions.record(prior, 'erase')
    draw()
    toolbar()
    return
  }
  if (act === 'color') {
    if (selectedMark >= 0 && draft.shapes[selectedMark].color !== colors[+k]) {
      const prior = reviewActions.snapshot()
      draft.shapes[selectedMark].color = colors[+k]
      change()
      reviewActions.record(prior, 'color')
      draw()
    }
    color = colors[+k]
    toolbar()
    return
  }
  if (act === 'clear') {
    if (current && verification.reviewable(current)) return
    const prior = reviewActions.snapshot()
    selectedMark = -1
    draft.shapes = []
    change()
    reviewActions.record(prior, 'clear')
    draw()
    toolbar()
  }
}
document.addEventListener('change', (e) => {
  const el = e.target

  if (el.matches('#moveChoices input')) countMoves()
  if (el.id === 'end') reviewActions.endMerge()
  if (el.name === 'acut-theme') prefs.setTheme(el.value)
  if (el.id === 'sort') {
    localStorage.setItem('acut.order.v2.' + file, el.value)
    side()
    $('#sort').focus()
    return
  }
  if (el.id === 'rf') reportRows()
  if (el.id === 'speed') {
    speed = Number(el.value)
    video.playbackRate = speed
    focusDesk()
    return
  }
  if (el.id === 'scope') {
    if (draft.f >= duration() - 1) {
      el.value = 'point'
      notify('最后一帧只能添加单帧批注')
      return
    }
    const prior = reviewActions.snapshot()
    draft.end = el.value === 'point' ? draft.f : Math.min(draft.f + 2 * F, duration() - 1)
    if (frame > draft.end) jump(draft.f)
    change()
    reviewActions.record(prior, 'scope')
    editor()
    draw()
  }
})
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.altKey && !e.isComposing) {
    e.preventDefault()
    reviewActions.shortcut(e.shiftKey)
    return
  }

  if (modal.open || zoom.open || wait.open || preview.opening) return
  if (prefs.isOpen()) {
    if (e.key === 'Escape') prefs.handle('backSettings')
    return
  }
  if (!prepared) return
  if (
    !readonly &&
    tab === 'desk' &&
    selectedMark >= 0 &&
    !e.target.matches('input,textarea,select') &&
    ['Backspace', 'Delete', 'Escape'].includes(e.key)
  ) {
    e.preventDefault()
    if (e.key === 'Escape') {
      selectedMark = -1
      toolbar()
      draw()
    } else tools('erase')
    return
  }
  if (tab === 'proof') {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key) && !e.target.matches('input,textarea,select')) {
      e.preventDefault()
      captions.action(e.key === 'ArrowRight' ? 'captionNext' : 'captionPrev')
    }
    return
  }
  if (e.isComposing || e.keyCode === 229 || e.key === 'Process') return
  if (e.target.id === 'memo' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (!e.repeat && !readonly && !saving) click('save').catch(fail)
    return
  }
  if (tab !== 'desk') return
  if (e.target.matches('textarea,input:not([type=range]),[contenteditable=true]')) return
  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault()
    if (!e.repeat) {
      focusDesk()
      togglePlay().catch(fail)
    }
    return
  }
  if (e.target.id === 'speed') {
    if (!['Tab', 'Escape'].includes(e.key)) e.preventDefault()
    return
  }
  if (e.target.matches('input,select')) return
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    jump(frame + (e.key === 'ArrowRight' ? 1 : -1))
  }
})
const api = window.acut,
  wait = $('#wait')
let video = document.createElement('video')
let file,
  version,
  snap,
  prepared,
  W = 1920,
  H = 1080,
  F = 25,
  notes = [],
  current,
  sel,
  draft,
  frame = 0,
  tab = 'desk',
  tool = 'move',
  color = colors[0],
  filter = 'all',
  speed = 1,
  visible = true,
  dirty = false,
  saving = null,
  drag = null,
  playing = false,
  raf,
  toastTimer
const duration = () => prepared?.total || 0,
  pad = (x) => String(x).padStart(2, '0')
const tc = (f, full = true, fps = F) =>
  pad(Math.floor(f / fps / 60)) + ':' + pad(Math.floor(f / fps) % 60) + (full ? ':' + pad(f % fps) : '')
const call = (action, params = {}) => api.call(file, { action, ...params })
const shotPath = (n, k) =>
  n.images ? 'file://' + n.images[k].split('/').map(encodeURIComponent).join('/') : ''
const shot = (n, k, alt) =>
  n.images
    ? '<img loading="lazy" data-img="' +
      k +
      '" data-id="' +
      esc(n.id) +
      '" alt="' +
      alt +
      '" src="' +
      shotPath(n, k) +
      '">'
    : '<small>无存档截图 · ' + (n.evidence === 'legacy' ? '旧版批注' : '请找回审片资料目录') + '</small>'
function fail(e) {
  let msg = String(e.message || e).replace(/^Error invoking remote method .*?Error: /, '')
  if (modal.open) $('#mtitle').textContent = msg.slice(-210)
  else notify(msg.slice(-250))
}
async function busy(title, fn) {
  if (wait.open) return
  $('#message').textContent = title
  $('#progress').textContent = '本机处理 · 保留原素材'
  wait.showModal()
  try {
    return await fn()
  } finally {
    wait.close()
  }
}
wait.oncancel = (e) => e.preventDefault()
api.watch((j) => {
  preview.watch(j)
  if (j.parts && Number.isInteger(j.index))
    $('#progress').textContent = '正在合成第 ' + (j.index + 1) + ' / ' + j.parts + ' 段'
})
function blank(f) {
  return { id: crypto.randomUUID(), f, end: f, shapes: [], text: '', state: 'open' }
}
function select(id, at = 0) {
  pause()
  saveError = ''
  deskScroll = null
  current = notes.find((n) => n.id === id) || null
  sel = current?.id
  frame = Math.min(duration() - 1, Math.max(0, current?.f ?? at))
  draft = current ? clone(current) : blank(frame)
  dirty = false
  visible = true
  tool = 'move'
  selectedMark = -1
  reviewActions.endMerge()
  drag = null
  render()
}
function convert(n) {
  return {
    ...n,
    state: n.status === 'resolved' ? 'ok' : n.status,
    f: n.frame,
    end: n.endFrame ?? n.frame,
    shapes: n.shapes.map((m) => ({
      p: m.points,
      type: m.kind,
      color: colors.includes(m.color) ? m.color : colors[0],
    })),
    reply: n.response,
  }
}
// 换片也会生成带 replyRev 的占位说明，但不代表 AI 已经回复。
function isImportNotice(n) {
  return n.approximate && n.reply === '已导入第 ' + snap.state.cutNumber + ' 版视频，尚未收到新版位置。'
}
async function syncNotes() {
  const result = await call('reviewList', { rev: snap.rev })
  notes = result.annotations.map(convert)
}
let deskDecision = null
function approvalMarkup() {
  const approval = deskDecision?.approval
  if (readonly || !approval?.approved) return ''
  const count = notes.filter((n) => n.state !== 'ok').length
  const by = approval.actor + ' · ' + new Date(approval.at).toLocaleString('zh-CN') + ' 通过'
  return (
    '<div class="flex" id="deskApproval"><span tabindex="0" class="ok" data-hint="' +
    esc(by) +
    '">已通过' +
    (count ? '<span> · 另有 ' + count + ' 条未处理</span>' : '') +
    '</span>' +
    B('revokeApproval', '撤销通过', '', 'flat small', '撤销整片通过，不改变批注') +
    '</div>'
  )
}
async function revokeApproval() {
  if (readonly || !deskDecision?.approval?.approved) return
  const target = file,
    decision = deskDecision
  const button = $('#deskApproval button')
  if (!button || button.disabled) return
  button.disabled = true
  try {
    await api.projects('decision', target, {
      rev: snap.rev,
      identity: decision.identity,
      seq: decision.approval.seq,
      actor: prefs.actor(),
      approved: false,
    })
    if (file !== target || decision !== deskDecision) return
    deskDecision = null
    $('#deskApproval')?.remove()
    notify('已撤销通过 · 未修改任何批注')
  } finally {
    button.disabled = false
  }
}
async function load(target, id, stay = false, rev = null) {
  pause()
  captions.leave()
  preview.reset()
  if (file !== target) viewport.reset()
  const lastRev = snap?.rev
  file = target
  deskDecision = null
  prepared = null
  deskScroll = null
  dirty = false
  current = null
  sel = null
  snap = null
  notes = []
  filter = 'all'
  if (!stay) tab = 'desk'
  readonly = !!rev
  if (!stay) reviewActions.reset()
  if (!target) return projectList()
  try {
    snap = await call('show', rev ? { rev } : {})
    if (!readonly) {
      const state = await api.approval(target)
      if (state?.rev === snap.rev) deskDecision = state
    }
    if (snap.rev !== lastRev) reviewActions.reset()
    F = snap.state.fps
    W = snap.state.canvas.width
    H = snap.state.canvas.height
    await syncNotes()
    const result = await call('reviewStart', { rev: snap.rev })
    if (result.partial) $('#opening').textContent = '正在载入首段画面…'
    prepared = await preview.setup(result, snap.rev)
    captions.init(await call('reviewSubtitles', { rev: snap.rev }))
    verification.reset()
    select(id || (!prepared.partial ? notes.find((m) => m.state !== 'ok')?.id : undefined), stay ? frame : 0)
    preview.background()
  } catch (e) {
    welcome(e.message)
  }
}
function header() {
  $('#head').innerHTML =
    '<div class="flex project"><div class="flex brand"><img src="brand.svg" alt="">Acut</div><button data-act="updates" class="releaseEntry" aria-label="查看本轮更新"><span class="tag ver">' +
    esc(version) +
    '</span>' +
    (localStorage.getItem('acut.lastReadNotes') === JSON.stringify(releases[0])
      ? ''
      : '<span id="newRelease">新</span>') +
    '</button><span class="divider"></span>' +
    B(
      'menu',
      '<b>' + esc(snap?.state.name || '审片记录') + '</b>' + I('ChevronDown'),
      '',
      'small',
      '返回审片列表、导入成片或找回审片记录',
    ) +
    approvalMarkup() +
    '</div>' +
    (prepared
      ? '<nav>' +
        [
          ['desk', '审片台', 'Clapperboard'],
          ['proof', '字幕校对', 'Captions'],
          ['agent', 'AI 视角', 'ScanEye'],
        ]
          .map(([a, b, c]) => B('tab:' + a, b, c, tab === a ? 'on' : ''))
          .join('') +
        '</nav>'
      : '<div class="spacer"></div>') +
    '<div class="actions">' +
    (snap
      ? B(
          'report',
          '审片报告',
          'FileText',
          'flat',
          !notes.length ? '还没有批注，保存一条后可以生成审片报告' : '',
          !notes.length,
        ) + B('send', '交给 AI', 'Send', 'primary', '', readonly || !prepared)
      : '') +
    '<span class="divider"></span><button data-act="account" id="avatar" aria-label="本机资料"></button>' +
    B('feedback', '反馈', 'MessageSquare', 'flat', '反馈问题或建议') +
    B('settings', '', 'Settings', 'icon flat', '设置中心') +
    '</div>'
  prefs.sync()
  reviewActions.buttons()
}
function welcome(problem) {
  prepared = null
  header()
  $('#workspace').className = 'empty'
  $('#side').innerHTML = ''
  $('#main').innerHTML =
    '<img src="brand.svg" alt=""><div><h1>' +
    (problem ? '暂时无法打开审片画面' : 'Acut 审片工作台') +
    '</h1><p style="margin-top:12px">' +
    esc(problem || '导入一条成片，或从菜单找回已有审片记录。') +
    '</p></div><div class="flex">' +
    B('movie', '导入成片', 'Film', 'primary') +
    B('home', '审片列表', 'ListChecks', 'sub') +
    '</div>' +
    (problem
      ? '<div class="flex">' +
        (readonly
          ? B('latest', '打开最新版', 'ArrowRight', 'flat')
          : B('reload', '重试', 'RefreshCw', 'flat')) +
        (notes.length ? B('report', '查看留存批注', 'FileText', 'sub') : '') +
        '</div>'
      : '') +
    '<small>素材和审片记录都保存在本机</small>'
}
function render() {
  captions.leave()
  $('#workspace').className = ''
  header()
  if (tab === 'proof') {
    captions.render()
    return
  }
  if (tab === 'desk') desk()
  else inspect()
  side()
}
const match = (n, k) => (k === 'fresh' ? isFresh(n) : k === 'all' || k === n.state)
function sortOrder() {
  return localStorage.getItem('acut.order.v2.' + file) || 'status'
}
function timeOrder(a, b) {
  return a.f - b.f || a.end - b.end || a.id.localeCompare(b.id)
}
function compareOrder(a, b) {
  const mode = sortOrder()
  if (mode === 'status') return verification.group(a) - verification.group(b) || timeOrder(a, b)
  return (mode === 'desc' ? -1 : 1) * (a.f - b.f || a.end - b.end) || a.id.localeCompare(b.id)
}
function ordered() {
  return notes.filter((n) => match(n, filter)).sort(compareOrder)
}
function sectionHead(n, i, all) {
  const group = verification.group(n)
  if (sortOrder() !== 'status' || (i && group === verification.group(all[i - 1]))) return ''
  return (
    '<div class="division">' +
    ['等你处理', '等 AI 回复', '已确认'][group] +
    '<span>' +
    all.filter((m) => verification.group(m) === group).length +
    '</span></div>'
  )
}
function side(keep = false) {
  const panel = $('#side')
  if (!keep) panel.innerHTML = tab === 'desk' ? '<section class="editor" id="editor"></section>' : ''
  else {
    $('#list')?.remove()
    $('.sidehead')?.remove()
  }
  panel.insertAdjacentHTML(
    'beforeend',
    '<div class="sidehead"><div class="between"><h2>批注<span>' +
      notes.length +
      '</span></h2><div class="flex">' +
      choice('sort', { status: '按状态', asc: '时间正序', desc: '时间倒序' }, sortOrder()) +
      (readonly
        ? B('latest', '只读 · 最新版', 'ArrowRight', 'small hot')
        : B('reload', '同步 AI 回执', 'RefreshCw', 'small flat', '读取 AI 回执和其他地方保存的修改')) +
      (tab === 'desk' && !readonly ? B('add', '新增', 'Plus', 'sub small') : '') +
      '</div></div><div class="flex filters">' +
      [
        ['all', '全部'],
        ['review', '待复核'],
        ['fresh', '本轮新增'],
      ]
        .map(([k, t]) =>
          B(
            'filter:' + k,
            t + ' ' + notes.filter((n) => match(n, k)).length,
            '',
            filter === k ? 'on' : 'flat',
          ),
        )
        .join('') +
      '</div></div><div id="list"></div>',
  )
  const el = $('#list')
  el.innerHTML =
    ordered()
      .map(
        (n, i, all) =>
          sectionHead(n, i, all) +
          '<div class="noteUnit ' +
          (sel === n.id ? 'chosenUnit' : '') +
          '"><button data-act="pick:' +
          encodeURIComponent(n.id) +
          '" class="note ' +
          (n.id === sel ? 'active' : '') +
          '">' +
          (n.images
            ? '<img loading="lazy" alt="" src="' + shotPath(n, 'thumb') + '">'
            : '<span class="muted">无截图</span>') +
          '<div><div class="between"><div class="time accent">' +
          tc(n.f) +
          (n.end > n.f ? ' – ' + tc(n.end) : '') +
          '</div>' +
          badge(n) +
          '</div><div class="body">' +
          esc(n.text || '仅画面标记') +
          '</div><small>第 ' +
          (n.originRound || 1) +
          ' 轮' +
          (n.shapes.length ? '' : ' · 纯文字') +
          '</small></div></button>' +
          '</div>',
      )
      .join('') ||
    (tab === 'agent' && !notes.length
      ? ''
      : '<div class="muted" style="padding:26px 10px;text-align:center">' +
        (notes.length
          ? '当前没有匹配的批注'
          : readonly
            ? '此历史记录没有批注'
            : '暂停后在画面上标记，或点击「新增」') +
        '</div>')
  if (!keep && $('#editor')) editor()
  const entries = ordered()
  for (const b of $$('[data-act=prevnote],[data-act=nextnote]'))
    b.disabled = !entries.length || (entries.length === 1 && entries[0].id === sel)
  const active = $('.note.active')
  if (active)
    el.scrollTop = Math.max(0, active.getBoundingClientRect().top - el.getBoundingClientRect().top - 30)
}
function draw() {
  const cv = $('#frame')
  if (!cv || !prepared) return
  preview.status()
  let active = visible && frame >= draft.f && frame <= draft.end

  const ctx = cv.getContext('2d')
  if (preview.pending(prepared)) {
    ctx.clearRect(0, 0, W, H)
  } else if (video.readyState >= 2 && !video.seeking) {
    ctx.drawImage(video, 0, 0, W, H)
    if (document.body.classList.contains('guide')) {
      ctx.save()
      ctx.strokeStyle = '#ffffffaa'
      ctx.lineWidth = W / 700
      ctx.setLineDash([W / 120, W / 150])
      ctx.strokeRect(W * 0.06, H * 0.06, W * 0.88, H * 0.88)
      ctx.restore()
    }
    overlay(ctx, active ? draft.shapes : [], active && tool === 'move' && !playing)
  }
  $('#tc').textContent = tc(frame)
  $('#tc').title = '第 ' + frame + ' 帧 · 分:秒:帧'
  if ($('#frameNum')) $('#frameNum').textContent = '帧 ' + frame
  $('#needle').style.left = (frame / Math.max(duration() - 1, 1)) * 100 + '%'
  $('#film').setAttribute('aria-valuenow', frame)
  if (!playing) away()
}
function pause() {
  preview.cancelResume()
  playing = false
  video.pause()
  away()
  if (raf) video.cancelVideoFrameCallback(raf)
  raf = null
  if ($('.play') && $('.play').dataset.playing) {
    $('.play').innerHTML = I('Play')
    delete $('.play').dataset.playing
  }
  queueMicrotask(preview.swap)
}
function jump(f) {
  pause()
  if (frame !== f && selectedMark >= 0) {
    selectedMark = -1
    toolbar()
  }
  const next = Math.max(0, Math.min(f, duration() - 1))
  if (!leaveFrame(next)) return
  frame = next
  if (!preview.pending(prepared)) video.currentTime = (frame + 0.25) / F
  else preview.swap()
  draw()
}
function wireVideo() {
  video.onseeked = () => {
    draw()
    preview.swap()
  }
  video.onended = () => {
    const resume = prepared?.partial && playing
    pause()
    const last = (prepared?.available || duration()) - 1
    if (leaveFrame(last)) frame = last
    draw()
    preview.reachedEnd(resume)
  }
}
wireVideo()
async function togglePlay() {
  if (playing) {
    pause()
    jump(frame)
    return
  }
  if (saving || committing) return
  if (dirty) {
    if (!safe()) return
    reviewActions.discard()
    select(sel, frame)
  }
  if (preview.pending(prepared)) return notify('该位置正在准备')
  if (frame >= duration() - 1) jump(0)
  video.playbackRate = speed
  selectedMark = -1
  toolbar()
  await video.play()
  playing = true
  $('.play').dataset.playing = 'true'
  $('.play').innerHTML = I('Pause')
  function tick(_, m) {
    if (!playing) return
    const next = Math.min(duration() - 1, Math.round(m.mediaTime * F))
    if (!leaveFrame(next)) {
      pause()
      video.currentTime = (frame + 0.25) / F
      return
    }
    frame = next
    draw()
    raf = video.requestVideoFrameCallback(tick)
  }
  raf = video.requestVideoFrameCallback(tick)
}
async function evidence(n) {
  const data = await call('reviewFrame', { rev: snap.rev, frame: n.f, force: prepared.force })
  const im = new Image()
  im.src = data
  await im.decode()
  const c = document.createElement('canvas')
  c.width = im.width
  c.height = im.height
  const ctx = c.getContext('2d')
  ctx.drawImage(im, 0, 0)
  ctx.scale(c.width / W, c.height / H)
  overlay(ctx, n.shapes, false)
  const thumb = document.createElement('canvas')
  thumb.width = 200
  thumb.height = Math.round((200 * H) / W)
  thumb.getContext('2d').drawImage(c, 0, 0, thumb.width, thumb.height)
  return {
    original: data,
    marked: n.shapes.length ? c.toDataURL('image/jpeg', 0.93) : data,
    thumb: thumb.toDataURL('image/jpeg', 0.78),
  }
}
let saveError = '',
  slowSave = false
const hasContent = () => !!(draft.text.trim() || draft.shapes.length)
function saveFeedback() {
  const status = $('#saved')
  if (!status) return
  status.textContent = slowSave ? '保存中…' : dirty ? '未保存' : current ? '已保存' : '草稿'
  const error = $('#saveProblem')
  error.hidden = !saveError
  error.textContent = saveError
  const b = $('#editor [data-act=save]')
  // Keep focus during an in-flight save; click() and save() already block repeated submissions.
  b.disabled = !saving && (!dirty || !hasContent())
  b.classList.toggle('primary', !b.disabled && !saving)
  b.classList.toggle('flat', !b.classList.contains('primary'))
  b.setAttribute('aria-disabled', String(b.disabled || !!saving))
  b.dataset.hint = saving
    ? '正在保存批注'
    : !hasContent()
      ? '写下意见或画标记后才能保存'
      : dirty
        ? '保存批注（Enter）'
        : '批注已保存，修改后可以再次保存'
  const cancel = $('#editor [data-act=cancel]')
  cancel.disabled = !dirty || !!saving
  cancel.dataset.hint = saving ? '正在保存批注' : dirty ? '放弃本次修改' : '没有待取消的修改'
  $('#editor [data-act=delete]').hidden = !current
}
let committing = false
async function commit(ops, note, id = sel) {
  if (committing || saving) return
  committing = true
  reviewActions.buttons()
  try {
    const stepId = ops[0].id || id,
      at = frame
    const next = await call('apply', { base: snap.rev, note: '审阅 · ' + note, ops })
    snap = next
    reviewActions.committed(next.rev, stepId, at)
    await syncNotes()
    dirty = false
    if (id !== null && !notes.some((n) => n.id === id)) id = notes.find((m) => m.state !== 'ok')?.id
    select(id, frame)
  } finally {
    committing = false
    reviewActions.buttons()
  }
}
function save() {
  if (saving) return saving
  if (!hasContent()) {
    $('#memo')?.focus()
    saveError = '请写下修改意见或添加画面标记。'
    saveFeedback()
    return false
  }
  if (!dirty && current) {
    focusDesk()
    return true
  }
  pause()
  const n = clone(draft),
    base = snap.rev,
    slot = reviewActions.reserve()
  saveError = ''
  slowSave = true
  saving = (async () => {
    try {
      const op = {
        op: 'annotate',
        id: n.id,
        originRound: n.originRound,
        frame: n.f,
        endFrame: n.end,
        text: n.text.trim(),
        shapes: n.shapes.map((m) => ({ kind: m.type, points: m.p, color: m.color })),
        images: await evidence(n),
      }
      const next = await call('apply', {
        base,
        note: '审阅 · ' + (current ? '编辑' : '新增') + '批注 · ' + tc(n.f),
        ops: [op],
      })
      snap = next
      reviewActions.committed(next.rev, n.id, n.f, slot)
      // Use the committed record, without an additional round-trip that could fail after a successful write.
      const saved = convert(next.savedAnnotation)
      if (!match(saved, filter)) filter = 'all'

      notes = notes
        .filter((m) => m.id !== n.id)
        .concat(saved)
        .sort((a, b) => a.f - b.f || a.id.localeCompare(b.id))
      sel = n.id
      current = saved
      dirty = changedSince(saved)
      if (!dirty) draft = clone(saved)
      header()
      if ($('#roundNum')) $('#roundNum').textContent = snap.round
      if ($('#editor h3')) $('#editor h3').textContent = editTitle()
      if ($('#pins')) {
        $('#pins').innerHTML = timelinePins()
        $('#pinLegend').innerHTML = pinLegend()
      }
      const top = $('#list')?.scrollTop || 0
      if (tab !== 'proof') side(true)
      if ($('#list')) $('#list').scrollTop = top
      if (tab !== 'desk' && tab !== 'proof') inspect()
      if (!dirty) {
        if ($('#memo')) $('#memo').value = draft.text
        focusDesk()
      }
      return !dirty
    } catch (e) {
      $('#memo')?.focus({ preventScroll: true })
      reviewActions.cancel(slot)
      dirty = true
      saveError =
        '保存失败 · ' +
        String(e.message || e)
          .replace(/^Error invoking remote method .*?Error: /, '')
          .slice(-160)
      return false
    } finally {
      slowSave = false
      saving = null
      saveFeedback()
      reviewActions.buttons()
    }
  })()
  saveFeedback()
  reviewActions.buttons()
  return saving
}
function fig(n, kind, t) {
  return (
    '<figure><figcaption><span>' +
    t +
    '</span>' +
    I('ZoomIn') +
    '</figcaption>' +
    shot(n, kind, t) +
    '</figure>'
  )
}
function totals() {
  return ['open', 'sent', 'review', 'ask', 'back', 'ok']
    .map((k) => statuses[k] + ' ' + notes.filter((n) => n.state === k).length)
    .join('　')
}
function inspect() {
  const n = current,
    panel = $('#main')
  if (!notes.length) {
    panel.innerHTML =
      '<section class="panel noEvidence"><h2>AI 收到的内容</h2><p>' +
      (readonly
        ? '此历史记录没有批注。'
        : '这条片子还没有批注。到审片台写下意见后，这里会显示 AI 收到的内容。') +
      '</p>' +
      B('tab:desk', '去审片台', 'ArrowLeft', 'sub') +
      '</section>'
    return
  }
  if (!n) {
    panel.innerHTML =
      '<div class="panel"><div class="between">从右侧选择一条批注，核对 AI 收到的内容。<div class="flex">' +
      B('prevnote', '', 'ChevronLeft', 'icon sub', '上一条') +
      B('nextnote', '', 'ChevronRight', 'icon sub', '下一条') +
      '</div></div></div>'
    return
  }
  const top =
    '<div class="between"><div class="flex"><span class="accent">第 ' +
    (n.originRound || 1) +
    ' 轮' +
    '</span><span class="time">' +
    tc(n.captureFrame ?? n.originFrame, true, n.captureFps || F) +
    '</span>' +
    badge(n) +
    '</div><div class="flex">' +
    B('prevnote', '', 'ChevronLeft', 'icon sub', '上一条') +
    B('nextnote', '', 'ChevronRight', 'icon sub', '下一条') +
    '</div></div>'
  const note =
    '<p>' +
    esc(n.text || '仅画面标记，未附文字意见') +
    '</p>' +
    (n.reason ? '<p class="accent">打回意见 · ' + esc(n.reason) + '</p>' : '') +
    (n.reply
      ? '<p class="muted">' + (isImportNotice(n) ? '换片提示' : '回执') + ' · ' + esc(n.reply) + '</p>'
      : '')
  let view
  if (tab === 'agent') {
    const texts = n.candidates.filter((l) => ['sub', 'fx'].includes(l.track) && l.text)
    const info = texts
      .map(
        (l) =>
          esc(l.track === 'sub' ? '字幕' : '动效') +
          ' · 「' +
          esc(l.text) +
          '」' +
          (l.locked ? ' · 已锁定，AI 不能直接修改' : ''),
      )
      .join('<br>')
    const sizes = n.captureCanvas || snap.state.canvas
    view =
      '<div class="between"><h2>AI 收到的内容</h2><span class="tag">' +
      (prepared.bare ? '成片直接审' : '来自剪辑工程') +
      '</span></div><p class="muted">Agent 就是帮你剪片或改片的 AI。这里只供核对，不会自动发送。</p>' +
      top +
      '<div class="pair">' +
      fig(n, 'original', '原始帧') +
      fig(n, 'marked', '你的标记') +
      '</div><div class="box">' +
      note +
      '<hr style="border:0;border-top:1px solid var(--line);margin:14px 0"><dl><dt>来源位置</dt><dd>第 ' +
      (n.captureFrame ?? n.originFrame) +
      ' 帧 · ' +
      sizes.width +
      ' × ' +
      sizes.height +
      (n.captureEnd > n.captureFrame ? ' · 至第 ' + n.captureEnd + ' 帧' : '') +
      '</dd><dt>标记信息</dt><dd>' +
      (n.shapes.map((s) => ({ rect: '方框', arrow: '箭头', pen: '笔迹' })[s.type]).join('、') || '文字意见') +
      '</dd><dt>这一帧能定位到什么</dt><dd>' +
      (info || '没有找到能单独修改的字幕或动效文字。') +
      '</dd><dt>为什么这样判断</dt><dd>' +
      (info
        ? n.shapes.length
          ? '这些文字在这一帧出现。请对照原图和标记，动效还要看前后画面。'
          : '这些文字在这一帧出现。批注没有画标记，具体位置以你的原话为准。'
        : (prepared.bare
            ? '导入的是成片，画面里的文字和图像已经合在一起。'
            : '这一帧没有单独的文字可供匹配。') + '要移动画面里的字，可能需要原始素材或重做这一块画面。') +
      '</dd></dl></div><div class="box"><div class="between"><h3>本审片记录共 ' +
      notes.length +
      ' 条</h3>' +
      (readonly ? '<small>历史修订 · 只读</small>' : B('send', '整轮交接', 'Send', 'primary small')) +
      '</div><p class="muted">' +
      totals() +
      '</p></div>' +
      B('raw', '技术详情', 'Code2', 'flat small', '查看批注编号、审片记录修订与原始数据')
  }
  panel.innerHTML =
    '<section class="panel">' + view + '<div class="panelHistory">' + historyButtons() + '</div></section>'
  reviewActions.buttons()
}
async function compare(n) {
  const target = $('#latest'),
    rev = snap.rev
  if (n.f >= duration()) {
    target.textContent = '原时间超出新版时长，仍可直接确认或打回。'
    return
  }
  if (preview.pending(prepared)) {
    target.textContent = '正在准备此帧…'
    return
  }
  const data = await call('reviewFrame', { rev, frame: n.f, force: prepared.force })
  if (!target.isConnected) return
  target.innerHTML =
    '<img alt="当前版" data-img="latest" src="' +
    data +
    '" style="width:100%;cursor:zoom-in;border-radius:8px">'

  if (!n.images) return
  $('#splitview').innerHTML =
    '<figcaption><button type="button" id="contrastMode" class="small sub">滑动对比</button><span>拖动滑块对比原图与当前帧</span><input aria-label="版本对比" type="range" id="split" value="50" style="accent-color:var(--accent)"></figcaption><div id="compareArea"><img src="' +
    data +
    '" draggable="false" alt="新版"><img src="' +
    shotPath(n, 'original') +
    '" id="before" draggable="false" alt="原图" style="clip-path:inset(0 50% 0 0)"><div id="line" style="position:absolute;top:0;bottom:0;left:50%;border-left:2px solid white"></div></div>'
  const split = $('#split'),
    area = $('#compareArea')
  const paired = $('#content .pair'),
    toggle = $('#contrastMode')
  function mode(sliding) {
    area.hidden = !sliding
    paired.hidden = sliding
    toggle.textContent = sliding ? '并排查看' : '滑动对比'
    toggle.setAttribute('aria-pressed', String(sliding))
  }
  mode(false)
  toggle.onclick = () => mode(area.hidden)
  split.oninput = () => {
    mode(true)
    $('#line').style.left = split.value + '%'
    $('#before').style.clipPath = 'inset(0 ' + (100 - split.value) + '% 0 0)'
  }
  area.onpointerdown = (e) => {
    area.setPointerCapture(e.pointerId)
    area.onpointermove(e)
  }
  area.onpointermove = (e) => {
    if (area.hasPointerCapture(e.pointerId)) {
      const b = area.getBoundingClientRect()
      split.value = (100 * (e.clientX - b.left)) / b.width
      split.oninput()
    }
  }
}
async function send() {
  return handoff.show()
}
function menu() {
  show(
    '审片记录',
    '<div class="menu">' +
      (file ? B('home', '返回审片列表', 'List', 'primary') + '<hr>' : '') +
      B('movie', '导入成片', 'Film') +
      B('open', '从磁盘找回审片记录', 'FolderOpen', 'flat small') +
      '</div>',
  )
}
async function click(a) {
  if (wait.open || preview.opening) return
  const [act, encoded] = a.split(':'),
    k = encoded ? decodeURIComponent(encoded) : null,
    n = current
  if (act === 'resolveBundle') return handoff.resolve()
  if (act === 'feedback') {
    pause()
    captions.pause()
    return feedbackUI.open()
  }
  if (act.startsWith('caption')) return captions.action(act)
  if (prefActions.includes(act)) {
    if (act === 'settings' || act === 'account' || act === 'prefPage') {
      captions.pause()
      pause()
      $('#toast').hidden = true
    }
    const result = prefs.handle(act, k)
    if (act === 'backSettings') draw()
    return result
  }
  if (
    readonly &&
    [
      'save',
      'delete',
      'add',
      'send',
      'submitted',
      'revokeApproval',
      'replace',
      'confirmBack',
      'accept',
      'reopen',
      'reject',
    ].includes(act)
  )
    return
  if (reviewActions.locked || committing) return
  if (act === 'contrast') {
    pause()
    return verification.contrast(n)
  }
  if (act === 'updates') {
    pause()
    captions.pause()
    prefs.show('about', 'news')
    return
  }
  if (tab === 'proof' && ['undo', 'redo'].includes(act)) return
  if (act === 'undo' || act === 'redo') return reviewActions.travel(act === 'redo')
  if (act === 'guide') {
    document.body.classList.toggle('guide')
    localStorage.setItem('acut.guide', String(document.body.classList.contains('guide')))
    const b = $('[data-act=guide]')
    b.outerHTML = guideButton()
    draw()
    return
  }
  if (
    saving &&
    [
      'save',
      'delete',
      'cancel',
      'revokeApproval',
      'replace',
      'submitted',
      'reload',
      'open',
      'movie',
      'home',
      'add',
      'prevnote',
      'nextnote',
      'pick',
      'locate',
      'detail',
      'send',
      'report',
      'accept',
      'confirmBack',
      'reopen',
    ].includes(act)
  ) {
    if (act === 'save') return
    if (!(await saving)) return
  }
  if (['tool', 'erase', 'color', 'clear'].includes(act)) return tools(act, k)
  if (
    [
      'open',
      'movie',
      'home',
      'latest',
      'replace',
      'reload',
      'pick',
      'prevnote',
      'nextnote',
      'locate',
      'detail',
    ].includes(act) &&
    !safe()
  )
    return
  if (['send', 'report'].includes(act) && dirty && !(await save())) {
    if (tab !== 'desk') {
      tab = 'desk'
      render()
    }
    return
  }
  if (dirty && ['accept', 'reopen', 'reject', 'confirmBack'].includes(act)) {
    notify('这条批注有未保存的修改，请先返回审片台保存或取消。')
    return
  }
  switch (act) {
    case 'revokeApproval':
      await revokeApproval()
      break
    case 'menu':
      menu()
      break
    case 'home':
      modal.close()
      await api.pick('close')
      await load(null)
      break
    case 'latest':
      modal.close()
      await preview.open('打开最新版', async () => load(await api.projects('open', file), sel))
      break
    case 'decide': {
      const row = rows[+k],
        approved = !row.approval?.approved,
        remaining = row.pending + row.review
      if (
        approved &&
        remaining &&
        !confirm('「' + row.name + '」还有 ' + remaining + ' 条未处理，仍要通过吗？批注将原样保留。')
      )
        return
      await api.projects('decision', row.file, {
        rev: row.rev,
        identity: row.identity,
        seq: row.approval?.seq || 0,
        actor: prefs.actor(),
        approved,
        confirmed: remaining,
      })
      await refreshProjects(++listEpoch)
      notify(approved ? '已通过 · 未修改任何批注' : '已撤销通过')
      break
    }
    case 'history':
      await versions(+k)
      break
    case 'refreshList':
      lastList = ''
      await refreshProjects(++listEpoch)
      break
    case 'pickFolder':
      await busy('查找文件夹中的审片记录', async () => {
        ++listEpoch
        const found = await api.discoverReviews(true)
        if (!found) return
        if (!found.length) return notify('这个文件夹中没有匹配的审片记录。可另选文件夹，或按原地址单独定位。')
        const matched = new Set(found.map((m) => m.previous))
        displayMoves([...found, ...moves.filter((m) => !matched.has(m.previous))])
      })
      break
    case 'acceptMoves':
      await acceptMoves(selectedMoves())
      break
    case 'enter':
      await openListed(+k)
      break
    case 'recover': {
      const [i, rev] = k.split('-').map(Number)
      const path = await api.projects('recover', rows[i].file, rev)
      if (path) {
        await refreshProjects()
        notify('已恢复为独立副本，原审片记录未改变')
      }
      break
    }
    case 'past': {
      const [i, rev] = k.split('-').map(Number)
      await openListed(i, rev)
      break
    }
    case 'reconnect':
    case 'locateFile': {
      const previous = rows[+k].file
      const matches = moves.filter((m) => m.previous === previous)
      if (act === 'locateFile' && matches.length === 1) return acceptMoves(matches)
      if (act === 'locateFile' && matches.length > 1) {
        $('#moveChoices input[value="' + moves.indexOf(matches[0]) + '"]').focus()
        return
      }
      await busy(act === 'reconnect' ? '重新定位素材' : '重新定位审片记录', async () => {
        await api.projects(act === 'reconnect' ? 'reconnect' : 'locate', previous)
        await refreshProjects(++listEpoch)
      })
      break
    }
    case 'open':
    case 'movie':
    case 'replace':
    case 'reload': {
      pause()
      modal.close()
      const previous = snap?.rev
      await preview.open('正在准备审片画面', async () => {
        const target =
          act === 'open'
            ? await api.pick('open')
            : act === 'reload'
              ? file
              : await api.movie(file, act === 'replace' ? snap.rev : undefined)
        if (target) await load(target, ['replace', 'reload'].includes(act) ? sel : null, act === 'reload')
      })
      if (act === 'reload' && prepared) {
        const replies = notes.filter(
          (n) =>
            n.replyRev > previous && n.reply && !isImportNotice(n) && ['review', 'ask'].includes(n.state),
        ).length
        notify(
          replies
            ? '已读取 ' + replies + ' 条新回执'
            : snap.rev > previous
              ? '已同步审片记录，暂无新回执'
              : '已是最新',
        )
      }
      break
    }
    case 'pick':
    case 'locate':
    case 'detail':
      modal.close()
      if (act !== 'pick') {
        filter = 'all'
        tab = 'desk'
      }
      reviewActions.discard()
      if (act === 'pick' && !notes.some((m) => m.id === k && match(m, filter))) filter = 'all'
      select(k)
      break
    case 'filter':
      filter = k
      side()
      break
    case 'prevnote':
    case 'nextnote': {
      const all = ordered(),
        at = all.findIndex((m) => m.id === sel),
        direction = act === 'prevnote' ? -1 : 1
      if (!all.length || (all.length === 1 && at === 0)) {
        notify(direction < 0 ? '没有上一条批注' : '没有下一条批注')
        return
      }
      const next = at < 0 ? (direction < 0 ? all.length - 1 : 0) : (at + direction + all.length) % all.length
      reviewActions.discard()
      select(all[next].id)
      $('#main').scrollTop = 0
      if (all[next].f >= duration()) notify('该批注在新版片尾之外，可直接确认或打回')
      break
    }
    case 'tab':
    case 'agent': {
      pause()
      modal.close()
      if (tab === 'desk') deskScroll = { id: sel, offset: $('#list').scrollTop }
      const scroll = $('#list')?.scrollTop || 0,
        at = frame,
        selected = selectedMark
      if (tab === 'desk' && dirty && k === 'proof') {
        notify('请先保存或取消当前批注')
        return
      }
      tab = k || 'agent'
      if (tab === 'desk' && draft && (at < draft.f || at > draft.end)) {
        if (!leaveFrame(at)) {
          tab = 'proof'
          return
        }
      }
      render()
      if ($('#list')) $('#list').scrollTop = scroll
      $('#main').scrollTop = 0
      if (tab === 'desk') {
        selectedMark = (current && current.id === sel) || dirty ? selected : -1
        jump(at)
        toolbar()
        if (deskScroll?.id === sel) $('#list').scrollTop = deskScroll.offset
      }
      break
    }
    case 'raw':
      show(
        '技术详情 · 批注 ' + n.id,
        '<p>审片记录修订：' +
          snap.rev +
          '</p><p>来源修订：' +
          (n.captureRev ?? n.originRev) +
          '</p>' +
          (n.tipsPx?.length
            ? '<p>箭头尖端：' + n.tipsPx.map((p) => '(' + p.join(', ') + ')').join('、') + '</p>'
            : '') +
          '<pre tabindex="0" id="rawData">' +
          esc(JSON.stringify(snap.state.annotations[n.id], null, 2)) +
          '</pre>' +
          B('copyRaw', '复制', 'Copy', 'sub small'),
      )
      $('#rawData').focus()
      break
    case 'copyRaw':
      await api.copy($('#rawData').textContent)
      $('[data-act=copyRaw]').textContent = '已复制'
      break
    case 'return':
      jump(draft.f)
      break
    case 'play':
      await togglePlay()
      break
    case 'prev':
      jump(frame - 1)
      break
    case 'next':
      jump(frame + 1)
      break
    case 'visible':
      flipMarks()
      break
    case 'zoomIn':
    case 'zoomOut':
    case 'fit':
      viewport.zoom(act)
      break
    case 'full':
      await $('.screen').requestFullscreen()
      break
    case 'add':
      add()
      break
    case 'save':
      await save()
      break
    case 'cancel':
      reviewActions.discard()
      select(sel, frame)
      break
    case 'delete':
      if (confirm('删除当前批注？历史版本将保留。'))
        await commit([{ op: 'removeNote', id: n.id }], '删除批注')
      break
    case 'send':
      await send()
      break
    case 'report':
      report()
      break
    case 'submitted':
      await handoff.submit()
      modal.close()
      notify('已标记交接 · 第 ' + snap.state.reviewRound + ' 轮')
      break
    case 'accept':
      await verification.accept(n)
      break
    case 'reopen':
    case 'confirmBack': {
      if (act === 'reopen' && filter === 'ok') filter = 'all'
      const op = { op: 'noteStatus', id: n.id, status: act === 'confirmBack' ? 'back' : 'review' }
      if (act === 'confirmBack') op.reason = $('#reason').value.trim()
      await commit([op], act === 'confirmBack' ? '打回批注' : '重新打开批注')
      modal.close()
      notify('复核状态已保存')
      break
    }
    case 'reject':
      show(
        '打回修改',
        '<textarea placeholder="还需要怎么改？" aria-label="打回意见" id="reason" rows="3"></textarea>' +
          B('confirmBack', '提交打回意见', 'Undo2', 'primary'),
      )
      break
    case 'close':
      modal.close()
      break
    case 'unzoom':
      zoom.close()
      break
    case 'original':
      zoomImage(
        shotPath(
          notes.find((n) => n.id === k),
          'original',
        ),
      )
      break
    case 'copy':
      await handoff.copy()
      break
    case 'download':
      await download()
      break
  }
}
function zoomImage(url) {
  $('#zoom img').src = url
  zoom.showModal()
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]')
  if (btn && !btn.disabled) click(btn.dataset.act).catch(fail)
  else if (e.target.dataset.img) zoomImage(e.target.src)
})
window.addEventListener('beforeunload', (e) => {
  if (saving || committing || reviewActions.locked) {
    e.preventDefault()
    e.returnValue = false
    notify('批注保存中，请稍后关闭')
    return
  }
  if (dirty && !safe()) {
    e.preventDefault()
    e.returnValue = false
  }
})
$('#mx').innerHTML = $('#zx').innerHTML = I('X')
const prefActions = [
  'account',
  'settings',
  'backSettings',
  'profileEdit',
  'profileSave',
  'photo',
  'prefPage',
  'prefJump',
  'copyConfig',
]
$('#prefSearch').oninput = (e) => prefs.search(e.target.value)
document.addEventListener('focusin', (e) => {
  if (e.target.id === 'rawData') e.target.scrollTop = 0
})
setInterval(() => {
  if (!file && !prefs.isOpen() && !modal.open && !wait.open && document.visibilityState === 'visible')
    refreshProjects().catch(fail)
}, 3500)

async function start() {
  api.onReviewKey(reviewActions.shortcut)
  version = await api.version()
  const last = await api.pick('current')
  file = last
  if (last)
    await preview.open('正在打开审片记录', async () => load(last, null, false, await api.pick('pinned')))
  else await projectList()
}
api.onProject(async (target) => {
  if (preview.opening || wait.open || saving || reviewActions.locked || committing || !safe()) return
  if (prefs.isOpen()) prefs.handle('backSettings')
  pause()
  modal.close()
  zoom.close()
  await preview.open('导入成片', async () => load(await api.acceptOpen(target))).catch(fail)
})
start().catch(fail)

let pendingCheck = false
setInterval(async () => {
  if (readonly || !file || !prepared || wait.open || modal.open || playing || pendingCheck) return
  pendingCheck = true
  const path = file
  try {
    const rev = await call('head')
    if (file !== path || !snap || rev <= snap.rev) return
    for (const b of $$('[data-act="reload"]')) {
      b.classList.add('hot')
      b.dataset.hint = '审片记录有更新，请同步 AI 回执后继续'
      b.dataset.stale = '1'
    }
  } catch {
  } finally {
    pendingCheck = false
  }
}, 5000)
