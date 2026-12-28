let deskScroll,
  readonly = false,
  rows = [],
  moves = [],
  retrySearchAt = 0,
  listBusy = false,
  lastList = '',
  listEpoch = 0
const shelfState = { query: '', view: 'all' }
const shelfViews = { all: '全部', pending: '待看', approved: '已通过' }
const pendingReview = (r) => !r.unavailable && !r.missing?.length && !r.approval?.approved
const normalizeName = (name) => name.normalize('NFKC').toLowerCase().trim()
function filterShelf() {
  // Keep the catalog's original row indices: history and approval actions must
  // still target the same file when earlier rows are hidden by a search.
  const needle = normalizeName(shelfState.query)
  let visible = 0,
    missing = 0
  $$('#projects .projectEntry').forEach((entry, i) => {
    const row = rows[i]
    const inView =
      shelfState.view === 'all' ||
      (shelfState.view === 'approved' ? row.approval?.approved : pendingReview(row))
    entry.hidden = !inView || !normalizeName(row.name).includes(needle)
    if (entry.hidden) return
    visible++
    if (row.unavailable) missing++
  })
  for (const button of $$('[data-shelf-view]'))
    button.setAttribute('aria-pressed', String(button.dataset.shelfView === shelfState.view))
  $('#shelfClear').hidden = !shelfState.query
  $('#shelfTools').hidden = !rows.length
  $('#shelfEmpty').hidden = !rows.length || !!visible
  $('#shelfReset').textContent = needle ? '清除搜索' : '查看全部'
  $('#moves').hidden = !missing
  const choices = $$('#moveChoices fieldset')
  let matched = 0
  for (const option of choices) {
    option.hidden = $('#project-' + option.dataset.row).hidden
    if (!option.hidden) matched++
  }
  const status = $('#moveStatus')
  if (status)
    status.textContent = matched
      ? '已找到 ' +
        matched +
        ' 条审片记录的新位置。请核对后接回。' +
        (missing > matched ? '另有 ' + (missing - matched) + ' 条暂未找到。' : '')
      : '暂未找到 ' + missing + ' 条审片记录。可选择搬迁后的文件夹批量查找。'
  if (choices.length) countMoves()
}
function recordPath(file, label = '审片记录地址', issue) {
  return `<details class="recordPath"><summary>${label}</summary>
    ${issue ? `<small>${esc(issue)}。请选择原来的审片记录文件，不是视频。</small>` : ''}
    <div class="filepath" title="${esc(file)}"><span>${esc(file)}</span></div>
    <button type="button" class="small flat" data-copy-path>${I('Copy')}复制地址</button></details>`
}
function shelfIntro() {
  return `<section id="shelfIntro" hidden>
    <div class="between"><h2>用 Acut 看片，把修改意见交给 AI</h2>
    <button type="button" class="flat icon" data-dismiss-intro aria-label="关闭上手说明">${I('X')}</button></div>
    <ol>
      <li><b>打开片子</b><p>导入成片，或打开 AI 交来的片子，审片记录保存在本机。</p></li>
      <li><b>写修改意见</b><p>在审片台暂停，写一句话或画框、箭头、笔迹，保存批注。</p></li>
      <li><b>看修改结果</b><p>交给 AI 后，收到修改后的成片再逐条确认或打回，字幕可在「字幕校对」里单独改。</p></li>
    </ol>
    <div class="flex"><button type="button" class="small sub" data-dismiss-intro>开始使用</button>
    ${B('prefPage:help', '查看使用说明', 'BookOpen', 'small flat')}</div></section>`
}
function bindShelf() {
  const search = $('#shelfQuery')
  search.value = shelfState.query
  search.oninput = () => {
    shelfState.query = search.value
    filterShelf()
  }
  $('.shelf').onclick = async (event) => {
    const button = event.target.closest('button')
    if (!button) return
    if (button.hasAttribute('data-dismiss-intro')) {
      $('#shelfIntro').hidden = true
      $('#shelfStartHelp').hidden = !!rows.length
      localStorage.setItem('acut.intro', 'dismissed')
      $('[data-act="movie"]').focus()
    } else if (button.hasAttribute('data-copy-path')) {
      try {
        await api.copy(button.closest('details').querySelector('.filepath span').textContent)
        notify('已复制地址')
      } catch {
        notify('复制失败，请选中地址手动复制')
      }
    } else if (button.dataset.shelfView) {
      shelfState.view = button.dataset.shelfView
      filterShelf()
    } else if (button.id === 'shelfClear' || button.id === 'shelfReset') {
      if (button.id === 'shelfReset' && !normalizeName(shelfState.query)) shelfState.view = 'all'
      shelfState.query = search.value = ''
      filterShelf()
      search.focus()
    }
  }
}
function selectedMoves() {
  return $$('#moveChoices fieldset:not([hidden]) input:checked')
    .filter((el) => el.value)
    .map((el) => moves[Number(el.value)])
}
function countMoves() {
  const button = $('[data-act="acceptMoves"]')
  const count = selectedMoves().length
  button.hidden = !$('#moveChoices fieldset:not([hidden])')
  button.disabled = !count
  button.textContent = '确认接回 ' + count + ' 条'
}
async function acceptMoves(selection) {
  if (!selection.length) return
  await busy('核对审片记录与素材', async () => {
    const count = await api.relocateReviews(selection)
    await refreshProjects(++listEpoch)
    notify('已接回 ' + count + ' 条审片记录 · 批注和通过状态不变')
  })
}
function displayMoves(found) {
  // Refreshing another record or choosing an additional folder must not undo
  // a user's decision to skip a candidate. Never preselect a new duplicate.
  const previous = Map.groupBy(moves, (m) => m.previous)
  const selected = new Map(
    $$('#moveChoices input:checked')
      .filter((el) => el.value)
      .map((el) => {
        const m = moves[Number(el.value)]
        return [m.previous, m.file]
      }),
  )
  const missing = new Set(rows.filter((r) => r.unavailable).map((r) => r.file))
  moves = found.filter((m) => missing.has(m.previous))
  const groups = Map.groupBy(moves.keys(), (index) => moves[index].previous)
  retrySearchAt = groups.size ? Infinity : Date.now() + 60000
  const panel = $('#moves')
  panel.innerHTML =
    '<div class="between"><div id="moveStatus" role="status"></div><div class="flex">' +
    B('pickFolder', '选择文件夹查找', 'FolderOpen', 'small sub') +
    (groups.size ? B('acceptMoves', '', '', 'small primary') : '') +
    '</div></div><div id="moveChoices"></div>'
  const choices = []
  rows.forEach((row, i) => {
    if (!row.unavailable) return
    const matches = groups.get(row.file) || []
    const many = matches.length > 1
    const action = many ? '选择新位置' : matches.length ? '确认接回' : '重新定位'
    $('#moveButton-' + i).innerHTML = B(
      'locateFile:' + i,
      action,
      matches.length ? 'MapPin' : 'FolderOpen',
      'small sub',
    )
    $('#moveInfo-' + i).textContent = many
      ? '请在上方选择副本'
      : matches.length
        ? '已找到同一份审片记录'
        : '暂时找不到这份审片记录'
    if (!matches.length) return
    const same = previous.get(row.file)
    const choice =
      same?.length === matches.length && matches.every((index, j) => same[j].file === moves[index].file)
        ? matches.find((index) => moves[index].file === selected.get(row.file))
        : many
          ? undefined
          : matches[0]
    const type = many ? `type="radio" name="move-${i}"` : 'type="checkbox"'
    const options = matches.map((index) => {
      const m = moves[index]
      return `<label><input value="${index}" ${type} ${choice === index ? 'checked' : ''}>
        <span>新位置：${esc(m.file)}</span></label>`
    })
    if (many)
      options.push(`<label><input ${type} value="" ${choice == null ? 'checked' : ''}>暂不接回</label>`)
    choices.push(`<fieldset data-row="${i}"><legend>${esc(row.name)}${many ? ' · 多个副本，请选一个' : ''}</legend>
      ${recordPath(row.file, '查看原地址')}${options.join('')}</fieldset>`)
  })
  $('#moveChoices').innerHTML = choices.join('')
  filterShelf()
}
async function projectList() {
  readonly = false
  moves = []
  const epoch = ++listEpoch
  header()
  $('#workspace').className = 'library'
  $('#side').innerHTML = ''
  $('#main').innerHTML =
    '<div class="shelf"><div class="between"><div><h1>审片列表 <small id="total"></small></h1><small>新交审优先 · 已通过的片子排在最后</small></div><div class="flex">' +
    B('refreshList', '', 'RefreshCw', 'flat icon', '刷新审片列表') +
    B('movie', '导入成片', 'Film', 'primary') +
    '</div></div>' +
    shelfIntro() +
    `<div class="between" id="shelfTools" hidden>
      <div class="shelfSearch">${I('Search')}<input id="shelfQuery" placeholder="搜索片名" aria-label="搜索片名" type="search" autocomplete="off">
      <button type="button" class="icon flat" id="shelfClear" aria-label="清除搜索" hidden>${I('X')}</button></div>
      <div role="group" aria-label="按通过状态查看" class="shelfViews">${Object.entries(shelfViews)
        .map(
          ([value, label]) =>
            `<button type="button" class="small" data-shelf-view="${value}">${label}</button>`,
        )
        .join('')}</div></div>
    <section id="moves" aria-label="找回审片记录" hidden></section><div id="projects">读取本机登记记录…</div>
    <div id="shelfStartHelp" hidden>${B('prefPage:help', '查看使用说明', 'BookOpen', 'small flat')}</div>
    <div id="shelfEmpty" hidden><p role="status">没有找到匹配的片子</p><button id="shelfReset" type="button" class="sub small">清除搜索</button></div></div>`
  bindShelf()
  lastList = ''
  await refreshProjects(epoch)
}
async function refreshProjects(epoch = listEpoch) {
  const container = $('#projects')
  if (!container || listBusy === epoch) return
  listBusy = epoch
  try {
    const next = await api.projects('list')
    if (!container.isConnected || epoch !== listEpoch) return
    const key = JSON.stringify(next)
    if (key === lastList && Date.now() < retrySearchAt) return
    const unavailable = (list) =>
      list
        .filter((r) => r.unavailable)
        .map((r) => r.file)
        .sort()
    const retainMatches =
      lastList && moves.length && JSON.stringify(unavailable(next)) === JSON.stringify(unavailable(rows))
    const expanded = [...container.querySelectorAll('button[aria-expanded=true]')].map(
      (b) => rows[+b.dataset.act.split(':')[1]]?.file,
    )
    const arrivals = next.filter(
      (n) => n.unread && !rows.some((r) => r.identity === n.identity && r.submissionRev === n.submissionRev),
    )
    if (lastList && arrivals.length)
      notify(
        '已交审 ' +
          arrivals.length +
          ' 条，请到审片列表打开' +
          arrivals.map((r) => '『' + r.name + '』').join('、'),
      )
    rows = next
    lastList = key
    const pending = rows.filter(pendingReview)
    $('#total').textContent =
      pending.length + ' 条待看 · 已通过 ' + rows.filter((r) => r.approval?.approved).length
    const intro = $('#shelfIntro')
    if (!intro.dataset.initialized) {
      const viewed = localStorage.getItem('acut.intro')
      intro.hidden = viewed === 'dismissed' || (!!viewed && !!rows.length)
      if (!viewed) localStorage.setItem('acut.intro', 'seen')
      intro.dataset.initialized = 'true'
    }
    container.innerHTML =
      rows
        .map((r, i) => {
          const problem = r.unavailable || r.missing?.length > 0
          const info = r.canvas
            ? esc(r.canvas.width) +
              ' × ' +
              esc(r.canvas.height) +
              '　' +
              pad(Math.floor(r.duration / 60)) +
              ':' +
              pad(Math.floor(r.duration % 60)) +
              '　' +
              esc(r.fps) +
              ' fps'
            : ''
          const passed = !!r.approval?.approved
          const state = passed
            ? '已通过'
            : problem
              ? '不可用'
              : r.pending || (!r.solved && !r.review)
                ? '待看'
                : r.review
                  ? '待复核'
                  : '批注已确认'
          return (
            '<article class="projectEntry" id="project-' +
            i +
            '"><div class="entryRow"><div class="projectInfo"><button class="projectTitle" data-act="enter:' +
            i +
            '" ' +
            (r.unavailable ? 'disabled' : '') +
            '>' +
            esc(r.name) +
            '</button>' +
            (r.file ? recordPath(r.file, r.unavailable ? '查看原地址' : '审片记录地址', r.unavailable) : '') +
            (r.submittedAt && !r.unavailable
              ? r.subtitleCount
                ? '<small class="subtitleReceipt">本片字幕 · ' + r.subtitleCount + ' 句</small>'
                : '<small class="subtitleReceipt">这次没带字幕稿</small>'
              : '') +
            (r.submittedAt
              ? '<div class="delivery"><span class="' +
                (r.unread ? 'fresh' : '') +
                '">' +
                (r.unread ? '新交审' : '最近交审') +
                '</span> ' +
                esc(new Date(r.submittedAt).toLocaleString('zh-CN', { hour12: false })) +
                '</div>'
              : '') +
            '</div><div class="projectNumbers"><div><span class="accent">第 ' +
            (r.round || '—') +
            ' 轮审片</span></div><small>' +
            info +
            '</small><small>修改于 ' +
            (r.updated ? esc(new Date(r.updated).toLocaleString('zh-CN', { hour12: false })) : '—') +
            '</small></div><div class="projectCounts"><span class="status ' +
            (passed
              ? 'sok'
              : problem
                ? 'sback'
                : state === '批注已确认'
                  ? 'sok'
                  : state === '待复核'
                    ? 'sreview'
                    : 'sask') +
            '">' +
            (r.unavailable && !passed ? `<span id="moveInfo-${i}">正在附近查找…</span>` : state) +
            (passed && r.pending + r.review ? ' · 另有 ' + (r.pending + r.review) + ' 条未处理' : '') +
            '</span>' +
            (r.unavailable
              ? passed
                ? `<small class="accent" id="moveInfo-${i}">正在附近查找…</small>`
                : ''
              : `<div>共 ${r.pending + r.review + r.solved} 条　待复核 ${r.review}　已确认 ${r.solved}</div>`) +
            '</div><div class="entryButtons">' +
            (r.unavailable
              ? '<div id="moveButton-' + i + '"></div>'
              : '<div class="entryOps">' +
                B('enter:' + i, '打开', 'ArrowRight', 'small sub') +
                B(
                  'decide:' + i,
                  passed ? '撤销通过' : '通过',
                  passed ? 'Undo2' : 'Check',
                  'small approvalButton',
                ) +
                '</div>' +
                B('history:' + i, '版本与轮次', 'ChevronDown', 'small flat')) +
            '</div></div>' +
            (!r.unavailable && problem
              ? '<div class="problem">源素材不可用 ' +
                r.missing.map((f) => recordPath(f, '查看原地址')).join('') +
                B('reconnect:' + i, '重新定位素材', 'FolderOpen', 'small sub') +
                '</div>'
              : '') +
            '<div class="history" id="history-' +
            i +
            '" hidden></div></article>'
          )
        })
        .join('') ||
      '<div class="startEmpty">' +
        I('Film') +
        '<h2>还没有待审片子</h2><p>导入成片，或从菜单找回已有审片记录。AI 交来的成片也会出现在这里。</p></div>'
    $('#shelfStartHelp').hidden = !!rows.length || !intro.hidden
    const panel = $('#moves')
    panel.hidden = !rows.some((r) => r.unavailable)
    retrySearchAt = Infinity
    if (retainMatches) displayMoves(moves)
    else if (!panel.hidden) {
      moves = []
      panel.textContent = '正在附近查找原审片记录…'
      filterShelf()
      let found = []
      try {
        found = await api.discoverReviews(false)
      } catch (e) {
        if (container.isConnected && epoch === listEpoch) fail(e)
      }
      if (!container.isConnected || epoch !== listEpoch) return
      displayMoves(found)
    } else {
      moves = []
      panel.replaceChildren()
      filterShelf()
    }
    for (let i = 0; i < rows.length; i++)
      if (expanded.includes(rows[i].file) && !rows[i].unavailable) await versions(i)
  } finally {
    if (listBusy === epoch) listBusy = false
  }
}
async function versions(i) {
  const area = $('#history-' + i),
    btn = $('[data-act="history:' + i + '"]')
  if (!area || !btn) return
  area.hidden = !area.hidden
  btn.setAttribute('aria-expanded', String(!area.hidden))
  if (area.hidden) return
  area.textContent = '读取历史…'
  const row = rows[i]
  const { rounds, items, decisions = [] } = await api.projects('history', row.file)
  if (!area.isConnected || area.hidden) return
  const stamp = (at) => esc(new Date(at).toLocaleString('zh-CN', { hour12: false }))
  area.innerHTML =
    '<h3>成片修改轮次</h3>' +
    decisions
      .map(
        (d) =>
          '<div class="historyDecision">' +
          stamp(d.at) +
          '　' +
          esc(d.actor) +
          '　' +
          (d.approved ? '通过' : '撤销通过') +
          ' · 当时未处理 ' +
          d.remaining +
          ' 条</div>',
      )
      .join('') +
    rounds
      .map(
        (r) =>
          '<button class="roundRow" data-act="past:' +
          i +
          '-' +
          r.rev +
          '"><b>第 ' +
          r.round +
          ' 轮</b><span>' +
          (r.cut ? '成片 ' + r.cut : '') +
          '</span><small>' +
          stamp(r.start) +
          ' — ' +
          (r.end ? stamp(r.end) : '当前轮') +
          '</small><span>共 ' +
          r.total +
          ' 条　已确认 ' +
          r.solved +
          '　待复核 ' +
          r.review +
          '</span><span class="muted">只读查看</span></button>',
      )
      .join('') +
    '<details class="autoSaves"><summary>审片记录修订（' +
    items.length +
    '）</summary><small>记录编号：' +
    esc(row.identity || '—') +
    '</small>' +
    items
      .map(
        (v) =>
          '<div class="revisionEntry"><button data-act="past:' +
          i +
          '-' +
          v.rev +
          '"><b>修订 #' +
          v.rev +
          '</b><span>第 ' +
          v.round +
          ' 轮</span><small>' +
          stamp(v.at) +
          '</small><span>' +
          esc(v.note) +
          '</span><span class="muted">只读查看</span></button>' +
          B('recover:' + i + '-' + v.rev, '恢复为副本', 'Copy', 'flat small') +
          '</div>',
      )
      .join('') +
    '</details>'
}
async function openListed(i, rev) {
  const r = rows[i]
  await preview.open('正在打开审片记录', async () =>
    load(await api.projects('open', r.file, rev), null, false, rev),
  )
}
