const hints = (() => {
  const bubble = document.getElementById('controlHint')
  const tips = {
    'tab:proof': '逐行校对常规字幕，生成独立文字稿',
    'tab:desk': '看片、圈问题、写批注的主页面',
    'tab:agent': '看 AI 会收到的原图、标记、位置和原文',
    updates: '查看本轮更新与历史版本',
    prevnote: '上一条批注：跳到前一条批注的位置',
    prev: '上一帧（←）',
    play: '播放 / 暂停（空格）',
    next: '下一帧（→）',
    nextnote: '下一条批注：跳到后一条批注的位置',
    'tool:move': '选择标记，拖动端点或整体移动',
    visible: '',
    report: '查看所有批注与截图，保存离线报告',
    send: '生成本轮清单并复制交接指令',
    full: '全屏预览，按 Esc 返回',
    settings: '打开设置中心',
    guide: '显示或隐藏画面中的安全区参考线',
    clear: '清空这条批注的全部标记',
    undo: '撤回上一步审阅操作',
    redo: '前进到已撤回的下一步',
    reload: '读取 AI 回执和其他地方保存的修改',
  }
  function describe(b) {
    if (b.disabled && b.dataset.act === 'report') return '还没有批注，保存一条后可以生成审片报告'
    if (b.disabled && b.dataset.act === 'send' && readonly) return '历史记录只读，请返回最新版再交接'
    return b.dataset.stale
      ? b.dataset.hint
      : tips[b.dataset.act] || b.dataset.hint || b.getAttribute('aria-label') || ''
  }
  let owner, timer, afterClick
  function hide() {
    cancelAnimationFrame(afterClick)
    clearTimeout(timer)
    owner?.removeAttribute('aria-describedby')
    owner = null
    if (bubble.matches(':popover-open')) bubble.hidePopover()
  }
  function show(b, delay) {
    hide()
    if (!b || !describe(b)) return
    owner = b
    timer = setTimeout(() => {
      if (!b.isConnected || !b.getClientRects().length) return hide()
      bubble.textContent = describe(b)
      if (b.id === 'avatar' && b.querySelector('.face'))
        bubble.prepend(b.querySelector('.face').cloneNode(true))
      b.setAttribute('aria-describedby', bubble.id)
      bubble.showPopover()
      const r = b.getBoundingClientRect(),
        gap = 7
      const x = Math.max(
        gap,
        Math.min(innerWidth - bubble.offsetWidth - gap, r.left + (r.width - bubble.offsetWidth) / 2),
      )
      const y =
        r.bottom + gap + bubble.offsetHeight <= innerHeight
          ? r.bottom + gap
          : r.top - gap - bubble.offsetHeight
      bubble.style.left = x + 'px'
      bubble.style.top = Math.max(gap, y) + 'px'
    }, delay)
  }

  function prepare() {
    if (owner && !owner.isConnected) hide()
  }
  new MutationObserver(prepare).observe(document.body, { subtree: true, childList: true })
  document.addEventListener('pointerover', (e) => {
    const b = e.target.closest('button, [data-hint]')
    if (b && !b.contains(e.relatedTarget)) show(b, 180)
  })
  document.addEventListener('pointerout', (e) => {
    if (owner?.contains(e.target) && !owner.contains(e.relatedTarget)) hide()
  })
  document.addEventListener('focusin', (e) => {
    hide()
    if (e.target.matches('button:focus-visible, [data-hint]:focus-visible')) show(e.target, 0)
  })
  document.addEventListener('focusout', hide)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('click', hide, true)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (b && ['play', 'visible'].includes(b.dataset.act))
      afterClick = requestAnimationFrame(() => {
        if (b.matches(':hover,:focus-visible')) show(b, 180)
      })
  })
  document.addEventListener(
    'scroll',
    (e) => {
      if (owner && e.target.contains(owner)) hide()
    },
    true,
  )
  window.addEventListener('blur', hide)
  window.addEventListener('resize', hide)
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && owner && document.querySelector('dialog[open]')) {
        hide()
        return
      }
      if (e.key === 'Escape' && owner) {
        e.preventDefault()
        e.stopImmediatePropagation()
        hide()
      }
    },
    true,
  )
  return { prepare }
})()
