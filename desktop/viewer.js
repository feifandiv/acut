const viewport = (() => {
  let z = 1,
    x = 0,
    y = 0,
    pan = null,
    obs
  const levels = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4]
  function reset() {
    z = 1
    x = 0
    y = 0
    pan = null
  }
  function layout() {
    const cv = $('#frame'),
      area = $('.screen')
    if (!cv || !area) return
    const fit = Math.min(area.clientWidth / W, area.clientHeight / H)
    cv.style.width = W * fit + 'px'
    cv.style.height = H * fit + 'px'
    const dx = Math.max(0, (W * fit * z - area.clientWidth) / 2),
      dy = Math.max(0, (H * fit * z - area.clientHeight) / 2)
    x = Math.max(-dx, Math.min(dx, x))
    y = Math.max(-dy, Math.min(dy, y))
    cv.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')'
    area.classList.toggle('magnified', z > 1)
    $('#ratio').textContent = Math.round(z * 100) + '%'
    $('[data-act=zoomIn]').disabled = z >= 4
    $('[data-act=zoomOut]').disabled = z <= 0.5
    draw()
  }
  function zoom(action, cx = 0, cy = 0) {
    const previous = z
    if (action === 'fit') reset()
    else {
      z = levels[Math.max(0, Math.min(levels.length - 1, levels.indexOf(z) + (action === 'zoomIn' ? 1 : -1)))]
      x = cx - ((cx - x) * z) / previous
      y = cy - ((cy - y) * z) / previous
    }
    layout()
  }
  function attach() {
    obs?.disconnect()
    const area = $('.screen')
    if (!area) return
    obs = new ResizeObserver(layout)
    obs.observe(area)
    area.onwheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        const b = area.getBoundingClientRect()
        e.preventDefault()
        zoom(
          e.deltaY < 0 ? 'zoomIn' : 'zoomOut',
          e.clientX - b.left - b.width / 2,
          e.clientY - b.top - b.height / 2,
        )
      } else if (z > 1) {
        e.preventDefault()
        x -= e.deltaX || (e.shiftKey ? e.deltaY : 0)
        y -= e.shiftKey ? 0 : e.deltaY
        layout()
      }
    }
    area.addEventListener(
      'pointerdown',
      (e) => {
        if (z <= 1 || e.button !== 0) return
        if (
          e.target.id === 'frame' &&
          !readonly &&
          !document.fullscreenElement &&
          (tool !== 'move' || (visible && frame === draft.f && hit(point(e)).i >= 0))
        )
          return
        e.stopPropagation()
        area.setPointerCapture(e.pointerId)
        pan = { x: e.clientX - x, y: e.clientY - y }
        area.classList.add('panning')
      },
      true,
    )
    area.onpointermove = (e) => {
      if (pan) {
        x = e.clientX - pan.x
        y = e.clientY - pan.y
        layout()
      }
    }
    area.onpointercancel =
      area.onpointerup =
      area.onlostpointercapture =
        () => {
          pan = null
          area.classList.remove('panning')
        }
    layout()
  }
  return { reset, attach, zoom }
})()
const preview = (() => {
  let instance = null,
    opening = false
  function label(text) {
    const track = $('#preparation')
    if (track) {
      track.textContent = text
      track.hidden = !text
    }
  }
  function pending(target) {
    return target?.partial && frame >= target.available
  }
  function status() {
    if (instance && prepared === instance.item)
      label((pending(prepared) ? '此帧正在准备 · ' : '') + instance.message)
  }
  function reset() {
    instance = null
  }
  async function open(title, work) {
    if (opening) return
    opening = true
    $('#opening').textContent = title
    $('#opening').hidden = false
    try {
      return await work()
    } finally {
      opening = false
      $('#opening').hidden = true
    }
  }
  async function ready(el, src) {
    if (el.src === src && el.readyState >= 2) return
    await new Promise((resolve, reject) => {
      const done = (ok) => {
        el.onloadeddata = null
        el.onerror = null
        clearTimeout(timer)
        if (ok) resolve()
        else reject(Error('当前视频无法直接解码'))
      }
      const timer = setTimeout(() => done(false), 15000)
      el.onloadeddata = () => done(true)
      el.onerror = () => done(false)
      el.src = src
      el.load()
    })
  }
  async function setup(result, rev) {
    let force = false
    try {
      await ready(video, result.url)
    } catch (e) {
      if (!result.direct) throw e
      force = true
      $('#opening').textContent = '正在准备首段画面…'
      result = await call('reviewStart', { rev, force })
      await ready(video, result.url)
    }
    result.force = force
    instance = { item: result, rev, project: file, message: result.partial ? '正在准备后续画面…' : '' }
    return result
  }
  function handoff(job) {
    const incoming = job?.next
    if (!incoming || job !== instance || playing || video.seeking || drag || job.swapping) return
    job.swapping = true
    const wanted = job.resume ? Math.min(job.item.available, duration() - 1) : frame
    const settle = () => {
      job.swapping = false
      if (job !== instance || playing || drag) return
      if (!job.resume && frame !== wanted) return handoff(job)
      frame = wanted
      if (video.seeking) return
      const previous = video
      video = incoming
      wireVideo()
      previous.onseeked = previous.onended = null
      previous.removeAttribute('src')
      previous.load()
      const strip = job.item.strip || job.result.strip
      Object.assign(job.item, job.result, { strip })
      job.next = null
      job.message = ''
      draw()
      status()
      if (tab === 'proof') captions.refresh()
      if (job.resume && tab === 'desk') {
        job.resume = false
        togglePlay().catch(fail)
      }
    }
    incoming.onseeked = () => {
      incoming.onseeked = null
      settle()
    }
    incoming.currentTime = (wanted + 0.25) / F
  }
  async function receive(job, result) {
    if (instance !== job || !result) return
    if (result.strip) {
      job.item.strip = result.strip
      const strip = $('#strip')
      if (strip) {
        const img = new Image()
        img.alt = ''
        img.src = result.strip
        strip.replaceChildren(img)
      }
    }
    if (job.item.partial && !result.partial && !job.loading) {
      job.loading = true
      const el = document.createElement('video')
      await ready(el, result.url)
      if (instance !== job) return
      job.result = result
      job.next = el
      job.message = '已准备完成'
      handoff(job)
      status()
    }
  }
  function watch(j) {
    if (!instance || j.project !== instance.project || j.rev !== instance.rev) return
    if (j.kind === 'proxy')
      instance.message =
        '已处理 ' + j.done + ' / ' + j.total + ' 帧' + (j.eta !== null ? ' · 约剩 ' + j.eta + ' 秒' : '')
    if (j.kind === 'warning') instance.message = j.message
    if (j.kind === 'playable') receive(instance, j.result).catch(fail)
    status()
  }
  function reachedEnd(resume) {
    if (!instance || !prepared?.partial) return
    instance.resume = resume
    if (instance.next) handoff(instance)
    else if (resume) notify('首段已播完，后续画面准备好后将继续播放')
  }
  function cancelResume() {
    if (instance) instance.resume = false
  }
  function background() {
    const job = instance
    if (!job) return
    if (!readonly) call('opened', { rev: job.rev }).catch(fail)
    if (!job.item.bare || (!job.item.partial && job.item.strip)) return
    call('reviewWarm', { rev: job.rev, force: job.item.force })
      .then((result) => receive(job, result))
      .catch((e) => {
        if (instance === job) {
          job.message = '准备未完成，请刷新重试'
          status()
          fail(e)
        }
      })
  }
  return {
    setup,
    reset,
    open,
    status,
    watch,
    background,
    pending,
    reachedEnd,
    cancelResume,
    swap: () => handoff(instance),
    get opening() {
      return opening
    },
  }
})()
