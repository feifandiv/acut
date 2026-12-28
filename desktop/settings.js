const prefs = (() => {
  const icon = (name) => '<i data-lucide="' + name + '"></i>'
  const icons = () => lucide.createIcons({ attrs: { width: 15, height: 15, 'stroke-width': 1.8 } })
  const btn = (a, title, i, k = '', cls = '') =>
    B(
      a + ':' + (k || ''),
      title,
      i
        ? i
            .split('-')
            .map((s) => s[0].toUpperCase() + s.slice(1))
            .join('')
        : '',
      cls,
    )

  const sections = {
    account: ['本机资料', 'user-round'],
    look: ['外观', 'monitor'],
    connect: ['AI 连接', 'plug'],
    keys: ['快捷键', 'keyboard'],
    files: ['文件与缓存', 'hard-drive'],
    about: ['版本与关于', 'info'],
    help: ['使用说明', 'book-open'],
    contact: ['联系与反馈', 'message-circle'],
  }
  const items = [
    ['account', 'profile', '本机资料', '头像 名字 编辑资料 更换头像'],
    ['connect', 'connection', '让 AI 把成片交回来', '复制给 AI 的连接说明，了解如何交审'],
    ['look', 'theme', '界面主题', '深色 浅色 跟随系统'],
    ['look', 'textSize', '文字大小', '小、标准、大 · 整个界面的字号'],
    ['keys', 'keys', '播放与审片快捷键', '播放 暂停 前进 长按 逐帧 撤回 删除标记 Ctrl+Z'],
    ['files', 'cache', '文件与缓存', '临时文件占用、按片清理预览与自动清理'],
    [
      'about',
      'version',
      '软件版本',
      '大版本、中型拓展、每次优化依次对应三位，进位后低位归零。修订号 单独记录历史。',
    ],
    ['about', 'news', '版本更新记录', '历史版本与每版的主要变化'],
    ['about', 'project', '项目主页与许可证', '官网、MIT 许可和问题反馈'],
    ['help', 'guide', '使用说明', '导入成片、写批注、交给 AI、复核与字幕校对 · 操作演示'],
    ['help', 'overview', '完整流程速览 · 30秒', '字幕校对、AI 视角、画面对照、逐条复核'],
    ['contact', 'contact', '联系与反馈', '复制反馈信息、邮箱、微信'],
  ]
  const technical = [
    ['connect', 'cli', 'CLI', '命令行提交成片、读取批注与回写'],
    ['connect', 'mcp', 'MCP', '本机 AI 工具和客户端接入配置'],
  ]
  const sizes = { small: '小', standard: '标准', large: '大' }
  function setSize(size) {
    document.documentElement.dataset.textSize = Object.hasOwn(sizes, size) ? size : 'standard'
  }
  setSize(localStorage.getItem('acut.textSize'))
  document.getElementById('settingsPage').addEventListener('change', (event) => {
    if (event.target.name !== 'acut-size') return
    setSize(event.target.value)
    localStorage.setItem('acut.textSize', document.documentElement.dataset.textSize)
  })
  const legacy = JSON.parse(localStorage.getItem('acut.profiles.v1') || 'null')
  const former = legacy?.users?.find((u) => u.id === legacy.active) || legacy?.guest
  let profile = JSON.parse(localStorage.getItem('acut.personal.v2') || 'null') || {
    name: former?.name?.trim() || '本机用户',
    mark: former?.mark || '',
  }
  if (former?.name && !localStorage.getItem('acut.personal.v2')) {
    try {
      localStorage.setItem('acut.personal.v2', JSON.stringify(profile))
    } catch {
      /* keep the original profile readable even if storage is full */
    }
  }
  const media = matchMedia('(prefers-color-scheme: dark)')
  let theme = localStorage.getItem('acut.theme') || 'dark'
  const modes = { dark: '深色', light: '浅色', system: '跟随系统' }
  const paint = () =>
    (document.documentElement.dataset.appearance =
      theme === 'system' ? (media.matches ? 'dark' : 'light') : theme)
  window.acut.onAppearance((mode, dark) => {
    if (theme === mode) document.documentElement.dataset.appearance = dark ? 'dark' : 'light'
  })
  function setTheme(value) {
    if (!Object.hasOwn(modes, value)) return
    theme = value
    localStorage.setItem('acut.theme', theme)
    paint()
    return window.acut
      .appearance(theme)
      .then((dark) => {
        if (theme === value) document.documentElement.dataset.appearance = dark ? 'dark' : 'light'
      })
      .catch(console.error)
  }
  setTheme(theme)
  document.body.classList.toggle('guide', localStorage.getItem('acut.guide') === 'true')
  let page, info, stopGuide
  const isOpen = () => !$('#settingsPage').hidden
  function avatar() {
    const inside = profile.photo
      ? '<img alt="" src="' + esc(profile.photo) + '">'
      : esc(profile.mark || Array.from(profile.name)[0])
    return '<span class="face">' + inside + '</span>'
  }
  function sync() {
    const b = $('#avatar')
    b.innerHTML = avatar() + '<span class="profileName">' + esc(profile.name) + '</span>'
    b.dataset.hint = profile.name + ' · 本机资料'
    b.setAttribute('aria-label', b.dataset.hint)
    icons()
  }
  function updateProfile(changes) {
    const next = { ...profile, ...changes }
    localStorage.setItem('acut.personal.v2', JSON.stringify(next))
    profile = next
    showPage('account')
  }
  function mark(id) {
    const elem = $('#pref-' + id)
    elem?.classList.add('highlight')
    elem?.scrollIntoView({ block: 'center' })
  }
  function row(id, name, desc, control = '') {
    return (
      '<div class="line" id="pref-' +
      id +
      '"><div><b>' +
      esc(name) +
      '</b><p>' +
      esc(desc) +
      '</p></div>' +
      control +
      '</div>'
    )
  }
  function accounts() {
    return (
      '<div class="profileCard" id="pref-profile"><button data-act="photo" aria-label="更换头像" class="profilePic">' +
      avatar() +
      '</button><div><h2>' +
      esc(profile.name) +
      '</h2><small>名字和头像只保存在这台 Mac，不是登录账号。</small><div class="flex">' +
      btn('profileEdit', '编辑资料', 'pencil') +
      btn('photo', '更换头像', 'image') +
      '</div><p id="photoError" role="alert" class="bad"></p></div></div>'
    )
  }
  async function connect(id) {
    const area = $('#connections')
    const result = await api.connections()
    if (!area.isConnected) return
    info = {
      ...result.examples,
      instructions:
        '剪好并保存本机成片后，请用 acut_submit_review 把成片交到 Acut。project（审片记录）和 movie（成片）都用本机绝对路径。每次新交审用新的 requestId，重试沿用同一编号与原参数。有字幕请带本版 SRT/VTT 的绝对路径 subtitles，核对回执字幕句数。交修改后的成片时使用原记录路径和最新修订号 base，并用 replies 逐条回复批注、说明改动和复核位置。完成后请报告结果，不自动打开窗口。\n\n如果还未连接，以下是本机 Acut 的 MCP 配置，修改客户端配置前请先征得我的同意：\n' +
        result.examples.mcp,
    }
    area.innerHTML =
      '<article id="pref-connection"><div class="between"><b>让 AI 把成片交回来</b>' +
      (result.mcp.ok
        ? '<small class="ok">本机可用</small>'
        : '<small class="bad">连接未就绪，请查看技术详情</small>') +
      '</div><p>将连接说明粘贴给负责剪辑的 AI。它需要在这台 Mac 上运行，能读取成片，并且自己会剪片或有剪辑工具。</p>' +
      '<p>只接入 MCP 就能交审，不必安装专用剪辑技能。连接本身不能让 AI 学会剪片，也不会替你修改设置。</p>' +
      btn('copyConfig', '复制给 AI 的连接说明', 'copy', 'instructions', 'primary') +
      '<small role="status" id="connectionCopy"></small></article>' +
      '<details id="advancedConnection"><summary>技术详情 · 命令行与配置原文</summary><div class="advancedCards">' +
      ['cli', 'mcp']
        .map(
          (k) =>
            '<article id="pref-' +
            k +
            '"><div class="row">' +
            icon(k === 'cli' ? 'terminal' : 'plug') +
            '<b>' +
            k.toUpperCase() +
            '</b><i class="spacer"></i><small class="' +
            (result[k].ok ? 'ok' : 'bad') +
            '">' +
            (result[k].ok
              ? '本机可用' + (result[k].count ? ' · ' + result[k].count + ' 项' : '')
              : esc(result[k].error)) +
            '</small></div><p>' +
            (k === 'cli'
              ? '终端命令读取当前审片记录或显示帮助。'
              : '合并至客户端 mcpServers，重新加载配置。') +
            '</p><details><summary>接入信息</summary><pre id="' +
            k +
            '">' +
            esc(info[k]) +
            '</pre></details>' +
            btn('copyConfig', '复制 ' + k.toUpperCase() + ' 接入信息', 'copy', k) +
            '</article>',
        )
        .join('') +
      '</div></details>'
    if (technical.some((item) => item[1] === id)) $('#advancedConnection').open = true
    icons()
    if (id) mark(id)
  }
  // Only the main process knows the URLs. Never forward a draft or project data.
  async function mountLinks(container, keys) {
    const { published } = await api.publicLinks().catch(() => ({ published: false }))
    if (!container.isConnected) return
    const status = container.querySelector('[role=status]')
    const labels = {
      home: '项目主页',
      source: 'GitHub 源码',
      license: 'MIT 许可证',
      issues: '公开问题反馈 · GitHub Issues',
    }
    for (const key of keys) {
      if (key !== 'home' && !published) continue
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'sub small'
      button.dataset.publicLink = key
      button.textContent = labels[key] + ' ↗'
      button.title = '在系统浏览器中打开' + labels[key]
      button.onclick = () => {
        status.textContent = ''
        api.openLink(key).catch(() => {
          status.textContent = '未能打开浏览器，请稍后重试。'
        })
      }
      container.insertBefore(button, status)
      container.hidden = false
    }
  }
  function about() {
    const entry = ([v, date, title, lines]) =>
      '<section class="release"><div class="flex"><b>v' +
      v +
      '</b><small>· ' +
      date +
      '</small></div><h3>' +
      title +
      '</h3><ul>' +
      lines.map((t) => '<li>' + t + '</li>').join('') +
      '</ul></section>'
    const recent = new Set(releases.map(([v]) => v).slice(0, 3))
    const date = releases.find(([v]) => v === version)?.[1]
    return (
      '<p>Acut 是一款本机审片工具，让你和剪辑 AI 对着同一帧画面沟通、复核修改。</p>' +
      '<div class="prefsLinks">' +
      btn('prefPage', '查看使用说明', 'book-open', 'help', 'sub') +
      btn('prefPage', '联系与反馈', 'message-circle', 'contact', 'sub') +
      '</div>' +
      row('version', '软件版本', date ? '版本日期 · ' + date : '', '<b>Acut ' + esc(version) + '</b>') +
      '<div id="pref-news"><h2>版本更新记录</h2>' +
      releases
        .filter(([v]) => recent.has(v))
        .map(entry)
        .join('') +
      '<details class="pastUpdates"><summary>更早的更新</summary>' +
      releases
        .filter(([v]) => !recent.has(v))
        .map(entry)
        .join('') +
      '</details></div>' +
      '<section id="pref-project"><h2>项目与许可</h2>' +
      '<p>Acut 自研代码采用 MIT 许可证，© 2026 feifandiv。第三方组件和素材遵循各自的许可。</p>' +
      '<div class="prefsLinks">' +
      btn('prefPage', '问题反馈', 'message-circle', 'contact', 'sub small') +
      '<span role="status"></span></div></section>'
    )
  }
  function guide() {
    const steps = [
      '导入成片，或打开 AI 交来的片子。',
      '暂停，框出要改的地方，写一句意见。',
      '保存批注，点「交给 AI」，把复制的内容发给剪辑 AI。',
      '收到修改后的成片，逐条确认或打回。',
    ]
    return (
      '<section id="pref-guide">' +
      '<p>AI 已经很会剪片，但剪出来的片子总有一些瑕疵，需要我们一条条指出、反复修改。具体是哪一帧、具体要改什么，如果只在对话框里用文字说，会越聊越长，效率也低。</p>' +
      '<p>Acut 把你停下的画面、圈出的位置和写下的意见放在一起。剪辑 AI 能对着原图改，改完再拿回来给你确认。</p>' +
      '<p>导入成片，或在审片列表打开 AI 交来的片子。暂停后写一条意见，也可以画框、箭头或笔迹。保存后点「交给 AI」，把复制的内容发给它。</p>' +
      '<p>收到修改后的成片，点黄色小点逐条核对，确认解决或打回。字幕可以在「字幕校对」里逐句改字，不会盖在画面上。</p>' +
      '<div class="between guideBar"><h2>基础操作演示</h2><div class="flex">' +
      '<button class="sub small" id="guideToggle">暂停</button><button class="sub small" id="guideRestart">重播</button>' +
      '<button class="sub small" id="guideSwitch">看步骤图</button></div></div>' +
      '<video id="guideMovie" aria-label="从打开成片到核对修改的无声演示" muted playsinline loop poster="demo/step1.jpg"></video>' +
      '<div id="guideSteps" hidden>' +
      steps
        .map(
          (text, i) =>
            '<figure><img src="demo/step' +
            (i + 1) +
            '.jpg" alt="第 ' +
            (i + 1) +
            ' 步"><figcaption>' +
            (i + 1) +
            ' · ' +
            text +
            '</figcaption></figure>',
        )
        .join('') +
      `</div><section id="pref-overview">
        <div class="between guideBar"><div><h2>完整流程速览 · 30秒</h2>
        <small>节奏较快，建议先看上面的基础演示</small></div>
        <div class="flex"><button type="button" class="sub small" id="overviewToggle" aria-controls="overviewMovie">看完整流程（30秒）</button>
        <button type="button" class="sub small" id="overviewRestart" hidden>重播</button></div></div>
        <video id="overviewMovie" hidden muted playsinline preload="none" poster="demo/overview.jpg" aria-label="完整流程速览，无声，30 秒"></video>
        <img id="overviewPoster" hidden alt="速览示例：在审片台标记画面">
        <div role="status" id="overviewStatus"></div>
        <div class="overviewTopics">字幕逐句改字 · AI 视角看交接内容 · 画面对照 · 逐条复核</div>
        <small>整片的「通过」和「撤销通过」在审片列表里操作。</small>
      </section><div class="prefsLinks">` +
      btn('prefPage', '联系与反馈', 'message-circle', 'contact', 'sub') +
      '</div></section>'
    )
  }
  // Resume only within this window. The guide never stores playback state on disk.
  const guideState = { time: 0, paused: false, manualStill: false }
  function mountGuide() {
    const movie = $('#guideMovie'),
      toggle = $('#guideToggle'),
      restart = $('#guideRestart'),
      swap = $('#guideSwitch'),
      overview = $('#overviewMovie'),
      playOverview = $('#overviewToggle'),
      replayOverview = $('#overviewRestart')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const controller = new AbortController(),
      options = { signal: controller.signal }
    let still = reduced.matches || guideState.manualStill,
      paused = guideState.paused,
      failed = false,
      focused = document.hasFocus()
    function pauseOverview() {
      overview.pause()
      if (!overview.hidden) playOverview.textContent = '继续'
    }
    function overviewFallback() {
      if (options.signal.aborted) return
      overview.pause()
      overview.hidden = playOverview.hidden = replayOverview.hidden = true
      const poster = $('#overviewPoster')
      poster.onload = () => (poster.hidden = false)
      poster.src = overview.poster
      $('#overviewStatus').textContent = '速览无法播放，请查看上方的基础演示或步骤图。'
    }
    function startOverview() {
      if (!focused || document.hidden) return
      paused = true
      update()
      if (!overview.hasAttribute('src')) {
        overview.src = 'demo/overview.mp4'
        overview.hidden = replayOverview.hidden = false
        $('#pref-overview').scrollIntoView({ block: 'start' })
      }
      playOverview.hidden = false
      playOverview.textContent = '暂停'
      overview.play().catch((error) => {
        if (error.name !== 'AbortError') overviewFallback()
      })
    }
    playOverview.onclick = () => (overview.paused ? startOverview() : pauseOverview())
    replayOverview.onclick = () => {
      overview.currentTime = 0
      startOverview()
    }
    overview.addEventListener('ended', () => (playOverview.hidden = true), options)
    overview.addEventListener('error', overviewFallback, options)
    function update() {
      if (options.signal.aborted) return
      movie.hidden = toggle.hidden = restart.hidden = still
      $('#guideSteps').hidden = !still
      swap.hidden = failed
      swap.textContent = still ? '看动态演示' : '看步骤图'
      toggle.textContent = paused ? '继续' : '暂停'
      if (document.hidden || !focused) pauseOverview()
      if (still || document.hidden || !focused) return movie.pause()
      if (!movie.hasAttribute('src')) {
        movie.src = 'demo/guide.mp4'
        if (guideState.time) movie.currentTime = guideState.time
      }
      if (paused) return movie.pause()
      movie.play().catch((error) => {
        if (error.name !== 'AbortError') fallback()
      })
    }
    function fallback() {
      still = failed = true
      update()
    }
    swap.onclick = () => {
      pauseOverview()
      still = !still
      guideState.manualStill = still
      paused = false
      update()
    }
    toggle.onclick = () => {
      pauseOverview()
      paused = !paused
      update()
    }
    restart.onclick = () => {
      pauseOverview()
      movie.currentTime = 0
      paused = false
      update()
    }
    movie.addEventListener('error', fallback, options)
    window.addEventListener(
      'blur',
      () => {
        focused = false
        update()
      },
      options,
    )
    window.addEventListener(
      'focus',
      () => {
        focused = true
        update()
      },
      options,
    )
    document.addEventListener('visibilitychange', update, options)
    reduced.addEventListener(
      'change',
      () => {
        if (reduced.matches) {
          pauseOverview()
          still = true
          update()
        }
      },
      options,
    )
    stopGuide = () => {
      controller.abort()
      overview.pause()
      movie.pause()
      if (movie.readyState) guideState.time = movie.currentTime
      guideState.paused = paused
      stopGuide = null
    }
    update()
  }
  function showPage(category, id) {
    stopGuide?.()
    pause()
    $('#settingsPage').hidden = false
    document.body.classList.add('prefs')
    $('#workspace').inert = true
    page = category || localStorage.getItem('acut.settingsPage')
    if (!Object.hasOwn(sections, page)) page = 'look'
    localStorage.setItem('acut.settingsPage', page)
    $('#prefSearch').value = ''
    $('#categories').innerHTML = Object.entries(sections)
      .map(
        ([k, [n, i]]) =>
          (k === 'account'
            ? '<h3>个人</h3>'
            : k === 'look'
              ? '<h3>软件</h3>'
              : k === 'help'
                ? '<h3>帮助</h3>'
                : '') + btn('prefPage', n, i, k, k === page ? 'active' : ''),
      )
      .join('')
    $('#avatar').classList.toggle('active', page === 'account')
    $('[data-act=settings]').classList.toggle('active', page !== 'account')
    $('#crumb').textContent = '设置 / ' + sections[page][0]
    let body = items
      .filter((i) => i[0] === page)
      .map(([, k, n, d]) => row(k, n, d))
      .join('')
    if (page === 'look')
      body =
        '<fieldset id="pref-theme" class="themes"><legend>界面主题</legend>' +
        Object.entries(modes)
          .map(
            ([value, label]) =>
              '<label><div class="themeSample ' +
              value +
              '"><i></i><b></b></div><span><input type="radio" name="acut-theme" value="' +
              value +
              '" ' +
              (value === theme ? 'checked' : '') +
              '>' +
              label +
              '</span></label>',
          )
          .join('') +
        '</fieldset><fieldset id="pref-textSize" class="themes"><legend>文字大小</legend>' +
        Object.entries(sizes)
          .map(
            ([value, label]) =>
              '<label><span><input type="radio" name="acut-size" value="' +
              value +
              '"' +
              (document.documentElement.dataset.textSize === value ? ' checked' : '') +
              '>' +
              label +
              '</span></label>',
          )
          .join('') +
        '</fieldset>'
    if (page === 'about') body = about()
    if (page === 'help') body = guide()
    if (page === 'files') body = '<div id="pref-cache"></div>'
    if (page === 'contact') body = '<div id="pref-contact"></div>'
    if (page === 'account') body = accounts()
    if (page === 'connect')
      body =
        '<p>Acut 可以让负责剪辑的 AI 把成片直接交到审片列表；不连接也能手动导入成片。</p><div id="connections">正在检查本机连接…</div>'
    if (page === 'keys')
      body = [
        ['播放 / 暂停', '空格'],
        ['逐帧移动', '← / →（可长按连续）'],
        ['上一帧 / 下一帧按钮', '按住鼠标，或聚焦按钮后长按空格或回车'],
        ['撤回上一步审阅操作', 'Ctrl+Z / ⌘Z'],
        ['前进到已撤回的下一步', 'Ctrl+Shift+Z / ⌘⇧Z'],
        ['删除所选标记', 'Delete / Backspace'],
        ['保存批注', 'Enter / ⌘ Enter / Ctrl Enter'],
        ['批注换行', 'Shift + Enter'],
      ]
        .map(([k, v], i) => row(i ? 'key' + i : 'keys', k, '', '<kbd>' + v + '</kbd>'))
        .join('')
    $('#prefsBody').innerHTML =
      '<small class="eyebrow">' +
      (page === 'account' ? '个人' : ['help', 'contact'].includes(page) ? '帮助' : '软件') +
      '</small><h1>' +
      sections[page][0] +
      '</h1>' +
      body
    if (page === 'help') mountGuide()
    if (page === 'files') Promise.resolve(cacheUI.mount($('#pref-cache'))).catch(fail)
    if (page === 'contact') Promise.resolve(feedbackUI.mount($('#pref-contact'))).catch(fail)
    if (page === 'about') {
      mountLinks($('#pref-project .prefsLinks'), ['home', 'source', 'license'])
      localStorage.setItem('acut.lastReadNotes', JSON.stringify(releases[0]))
      $('#newRelease')?.remove()
    }
    $('#prefsContent').scrollTop = 0
    sync()
    if (page === 'connect') connect(id).catch(fail)
    else if (id) mark(id)
  }
  function search(q) {
    stopGuide?.()
    if (!q.trim()) return showPage(page)
    const term = q.trim() === '账号' ? '本机资料' : q.trim().toLowerCase()
    const matches = [...items, ...technical].filter(([k, , name, description]) =>
      [sections[k][0], name, description].join(' ').toLowerCase().includes(term),
    )
    $('#crumb').textContent = '设置 / 搜索'
    $('#prefsContent').scrollTop = 0
    $('#prefsBody').innerHTML =
      '<h1>搜索结果 · ' +
      matches.length +
      '</h1>' +
      matches
        .map(([k, id, n, d]) =>
          row(id, n, sections[k][0] + ' · ' + d, btn('prefJump', '定位', 'arrow-up-right', id)),
        )
        .join('')
    icons()
  }
  function handle(a, k) {
    switch (a) {
      case 'settings':
        return showPage()
      case 'account':
        return showPage('account')
      case 'prefPage':
        return showPage(k)
      case 'prefJump':
        return showPage([...items, ...technical].find((i) => i[1] === k)[0], k)
      case 'copyConfig': {
        const label = k === 'instructions' ? '给 AI 的连接说明' : k.toUpperCase() + ' 接入信息'
        const status = $('#connectionCopy')
        return api
          .copy(info[k])
          .then(() => {
            status.textContent = '已复制' + label
            notify(status.textContent)
          })
          .catch(() => {
            status.textContent = '复制失败，请重试或从技术详情中手动复制。'
            notify(status.textContent)
          })
      }
      case 'backSettings':
        stopGuide?.()
        $('#settingsPage').hidden = true
        document.body.classList.remove('prefs')
        $('#workspace').inert = false
        $('#avatar').classList.remove('active')
        $('[data-act=settings]').classList.remove('active')
        return
      case 'profileEdit':
        show(
          '编辑本机资料',
          '<label>名字<input id="accountName" maxlength="30" value="' +
            esc(profile.name) +
            '"></label>' +
            btn('profileSave', '保存名字', 'check', '', 'primary'),
        )
        $('#accountName').select()
        return
      case 'profileSave': {
        const name = $('#accountName').value.trim()
        if (!name) {
          $('#accountName').setCustomValidity('名字不能为空')
          $('#accountName').reportValidity()
          $('#accountName').oninput = (e) => e.target.setCustomValidity('')
          return
        }
        updateProfile({ name, mark: name === profile.name ? profile.mark : '' })
        modal.close()
        return
      }
      case 'photo':
        return api
          .avatar()
          .then((photo) => {
            if (photo) updateProfile({ photo })
          })
          .catch(() => {
            const box = $('#photoError')
            if (box) box.textContent = '图片无法读取或保存，请换一张图片。原头像已保留。'
            else notify('更换头像失败，原头像已保留。')
          })
    }
  }
  return { actor: () => profile.name, show: showPage, sync, isOpen, search, handle, setTheme, mountLinks }
})()
