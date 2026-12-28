const cacheUI = (() => {
  function size(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB']
    let i = 0
    while (bytes >= 1024 && i < units.length - 1) {
      bytes /= 1024
      i++
    }
    return bytes.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' ' + units[i]
  }

  function card({ id, name, bytes }) {
    return `<article class="cacheCard">
      <div class="cacheCover" aria-hidden="true">${I('Film')}</div>
      <h3 title="${esc(name)}">${esc(name)}</h3>
      <div class="cacheLine"><span>${size(bytes)}</span>
        <button type="button" class="small sub" data-cache="clear" data-id="${esc(id)}" aria-label="清理《${esc(name)}》的预览缓存">${I('Trash2')}清理</button>
      </div></article>`
  }

  // Only request images that are near the viewport. A failed frame is not a
  // failed inventory, and a slow decoder never blocks a clear operation.
  function covers(container) {
    const queue = []
    let running = 0
    function drain() {
      while (queue.length && running < 2) {
        const cover = queue.shift()
        if (!cover.isConnected || !cover.getClientRects().length) continue
        const id = cover.parentNode.querySelector('[data-cache=clear]').dataset.id
        running++
        api
          .cache('thumbnail', { id })
          .then((src) => {
            if (!src || !cover.isConnected) return
            const img = new Image()
            img.alt = ''
            img.onload = () => cover.replaceChildren(img)
            img.src = src
          })
          .catch(() => {})
          .finally(() => {
            running--
            drain()
          })
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue
          observer.unobserve(target)
          queue.push(target)
        }
        drain()
      },
      { root: $('#prefsContent'), rootMargin: '150px' },
    )
    for (const el of container.querySelectorAll('.cacheCover')) observer.observe(el)
    return observer
  }

  async function mount(container) {
    container.classList.add('cachePanel')
    container.innerHTML = '<p role="status">正在统计临时文件…</p>'
    let busy = false,
      data,
      observer
    const visible = () => container.isConnected && !$('#settingsPage').hidden
    function render(next) {
      data = next
      observer?.disconnect()
      const { days, total, previews, shared } = data
      const expanded = container.querySelector('details')?.open
      const info = '包括每条片子的预览和软件自动管理的播放临时文件，不含批注、截图或报告。'
      container.innerHTML = `<section class="cacheSummary">
        <div class="cacheLine"><div class="cacheLabel">临时文件占用<button type="button" class="cacheHint" aria-label="${info}" data-hint="${info}">?</button></div><strong>${size(total)}</strong></div>
        <div class="cacheLine"><b id="cachePolicy">自动清理</b>
          <div id="cacheDays" role="group" aria-labelledby="cachePolicy">${[15, 30, 0].map((n) => `<button type="button" data-cache="days" data-days="${n}" aria-pressed="${days === n}">${n ? n + ' 天' : '从不清'}</button>`).join('')}</div>
        </div>
        <p>${days ? '超过这个天数没打开的片子，临时预览会自动清理；下次打开会重新生成。' : '不会自动清理临时预览，你仍可按片清理。'}</p>
      </section>
      <div class="cacheLine cacheHeading"><h2>每条片子的预览缓存</h2>
        <button class="icon flat" data-cache="list" aria-label="刷新占用" data-hint="刷新占用">${I('RefreshCw')}</button></div>
      <div id="cacheStatus" role="status"></div>
      ${previews.length ? `<div class="cacheGrid">${previews.map(card).join('')}</div>` : '<p class="cacheEmpty">暂时没有可以清理的预览</p>'}
      <p class="cacheFoot">缓存是看片时临时生成的文件；清理后不影响批注、截图、成片和原视频，只是下次打开会重新加载。</p>
      <details class="cacheAdvanced" ${expanded ? 'open' : ''}><summary>高级设置</summary>
        <p>播放临时文件保存位置</p><code>${esc(shared.dir)}</code>
        <div class="flex"><button class="small sub" data-cache="choose">选择目录</button>
        ${data.custom ? '<button class="small flat" data-cache="reset">恢复默认位置</button>' : ''}</div>
      </details>`
      if (shared.error) {
        message('播放临时文件的位置不可用，请在高级设置中重新选择。')
      }
      observer = covers(container)
    }
    function message(text) {
      const area = container.querySelector('#cacheStatus')
      if (area) area.textContent = text
      else container.textContent = text
      if (visible()) notify(text)
    }
    async function request(action, options = {}) {
      if (busy || (action === 'days' && options.days === data?.days)) return
      busy = true
      container.setAttribute('aria-busy', 'true')
      try {
        const next = await api.cache(action, options)
        if (!visible() || !next) return
        render(next)
        if (action === 'clear')
          message(`已释放 ${size(next.freed)}` + (next.skipped ? ' · 使用中或已变化的文件已保留' : ''))
        else if (action === 'days')
          container.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true })
        else if (action !== 'list' && !next.shared.error) message('保存位置已更新')
      } catch {
        if (visible()) {
          message('暂时无法完成操作，请刷新后重试。')
          if (!data)
            container.insertAdjacentHTML(
              'beforeend',
              '<button class="sub small" data-cache="list">重新加载</button>',
            )
        }
      } finally {
        busy = false
        container.removeAttribute('aria-busy')
      }
    }
    container.onclick = (e) => {
      const hint = e.target.closest('.cacheHint')
      if (hint) return notify(hint.dataset.hint)
      const button = e.target.closest('[data-cache]')
      if (!button) return
      const { cache, id, days } = button.dataset
      request(cache, cache === 'days' ? { days: Number(days) } : { id })
    }
    await request('list')
  }
  return { mount }
})()
