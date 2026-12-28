const feedbackUI = (() => {
  const system = (info) => `Acut ${info.version} · macOS ${info.macOS}`
  const control = (id, text, css = 'sub') =>
    `<button type="button" class="${css}" data-feedback="${id}">${text}</button>`
  const target = (root, id) => root.querySelector(`[data-feedback="${id}"]`)
  const advice = (info) => `<div class="issueLinks" hidden>
    <small>公开反馈前请遮掉真实片名、路径、头像和联系方式。不会自动附上反馈内容。</small>
    <span role="status"></span></div>
    <small>安全问题请勿公开，请私下发邮件至${esc(info.emails?.[0] || '「联系与反馈」中的邮箱')}。</small>`
  async function copy(text, status, done) {
    try {
      await api.copy(text)
      status.textContent = done
    } catch {
      status.textContent = '复制失败，请重试或手动复制。'
    }
  }
  function enlarge(src, qr = false) {
    zoom.classList.toggle('contactZoom', qr)
    zoom.addEventListener(
      'close',
      () => {
        zoom.classList.remove('contactZoom')
        $('#zoom img').removeAttribute('src')
        $('#zoom img').alt = '放大画面'
      },
      { once: true },
    )
    $('#zoom img').alt = qr ? '微信二维码' : '反馈截图'
    zoomImage(src)
  }
  async function mount(container) {
    const info = await api.feedback('info')
    if (!container.isConnected) return
    container.innerHTML = `<div class="contactGrid">
      <div class="contactInfo"><p>遇到问题或有建议，可以联系${esc(info.author)}。点击邮箱即可复制。</p>
      ${info.emails.map((email, i) => control('email' + i, esc(email) + I('Copy'), 'contactEmail')).join('')}
      <div class="contactSystem"><p>反馈信息只包含下方两项，不含任何片名、路径或批注。</p>
      <div>${esc(system(info))}</div>${control('system', '复制反馈信息')}</div>
      <div role="status" aria-live="polite"></div></div>
      <button class="contactCard" type="button" hidden><img alt="${esc(info.author)}的微信二维码"><span>微信扫码添加 · 点击放大</span></button></div>
      ${advice(info)}`
    prefs.mountLinks(container.querySelector('.issueLinks'), ['issues'])
    const status = container.querySelector('[role=status]')
    info.emails.forEach(
      (email, i) => (target(container, 'email' + i).onclick = () => copy(email, status, '邮箱已复制')),
    )
    target(container, 'system').onclick = () => copy(system(info), status, '反馈信息已复制')
    const card = container.querySelector('.contactCard'),
      img = card.querySelector('img')
    img.onload = () => (card.hidden = false)
    img.onerror = () => (card.hidden = true)
    card.onclick = () => enlarge(img.src, true)
    if (info.qr) img.src = info.qr
  }

  async function screenshot(file) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024)
      throw Error('请选择 15 MB 以内的 PNG、JPEG 或 WebP 截图。')
    const bitmap = await createImageBitmap(file)
    try {
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/jpeg', 0.92)
    } finally {
      bitmap.close()
    }
  }
  // Only retain an unsent draft in this window's memory. Closing the app, a
  // confirmed submission or explicit discard removes it, including screenshots.
  let draft
  async function open() {
    if (draft?.sending) return notify('正在提交反馈，请稍候。')
    const info = await api.feedback('info')
    const state = (draft ??= { type: '遇到问题', summary: '', description: '', contact: '', images: [] })
    show(
      '反馈',
      `<form id="feedbackForm">
      <fieldset><legend>问题类型</legend><div class="fbTypes">${['遇到问题', '功能建议']
        .map(
          (type) =>
            `<label><input type="radio" name="type" value="${type}" ${state.type === type ? 'checked' : ''}>${type}</label>`,
        )
        .join('')}</div></fieldset>
      <label>一句话概括<input name="summary" maxlength="120" placeholder="例如：切换片子后播放不了" required></label>
      <label>详细描述<textarea name="description" maxlength="4000" rows="3" placeholder="做了什么、遇到什么、希望怎样？" required></textarea></label>
      <div class="fbShots"><div class="flex">${control('add', I('ImagePlus') + '添加截图')}<small>或直接粘贴 · <span id="fbCount"></span> / 9</small></div>
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden><div id="fbImages"></div></div>
      <label>联系方式（选填）<input name="contact" maxlength="120" placeholder="微信或邮箱，方便我们联系你"></label>
      <small>${info.enabled ? '只发送本次填写的文字、联系方式、截图和以下版本信息，请先遮挡隐私。' : '此版本不在线提交。复制文字后请自行发送，截图需另附，请先遮挡隐私。'}<br>${esc(system(info))}</small>
      <div class="fbAlt">不想填表可以直接发邮件或加微信。${control('contact', '联系与反馈', 'flat small')}</div>
      ${advice(info)}
      <div id="fbStatus" role="status" aria-live="polite"></div>
      <div class="fbActions">${control('clear', '清空草稿', 'flat small')}<i class="spacer"></i>
      ${control('copy', '复制反馈内容', info.enabled ? 'sub' : 'primary')}
      ${info.enabled ? '<button type="submit" class="primary">提交反馈</button>' : ''}</div>
    </form>`,
    )
    const form = $('#feedbackForm'),
      status = $('#fbStatus'),
      pick = form.querySelector('[type=file]')
    const submit = form.querySelector('[type=submit]'),
      add = target(form, 'add')
    prefs.mountLinks(form.querySelector('.issueLinks'), ['issues'])
    for (const field of ['summary', 'description', 'contact']) form.elements[field].value = state[field]
    form.oninput = (e) => {
      if (['type', 'summary', 'description', 'contact'].includes(e.target.name)) {
        state[e.target.name] = e.target.value
        state.requestId = null
        status.textContent = ''
      }
    }
    // Enter in a short text field must never cause an accidental upload.
    form.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.matches('input') && !e.isComposing) e.preventDefault()
    }
    function images() {
      const area = form.querySelector('#fbImages')
      area.replaceChildren()
      form.querySelector('#fbCount').textContent = state.images.length
      add.disabled = state.images.length === 9
      state.images.forEach((src, i) => {
        const cell = document.createElement('div')
        cell.innerHTML = `<button type="button"><img alt="预览第 ${i + 1} 张截图"></button><button type="button" aria-label="删除第 ${i + 1} 张截图">${I('X')}</button>`
        cell.querySelector('img').src = src
        cell.firstElementChild.onclick = () => enlarge(src)
        cell.lastElementChild.onclick = () => {
          state.images.splice(i, 1)
          state.requestId = null
          images()
          status.textContent = '已移除截图'
        }
        area.append(cell)
      })
    }
    images()
    let processing = false
    async function attach(files) {
      if (processing || state.sending) return
      if (files.length + state.images.length > 9) {
        status.textContent = '最多添加 9 张截图，请减少后再添加。'
        return
      }
      processing = true
      add.disabled = true
      if (submit) submit.disabled = true
      status.textContent = '正在处理截图…'
      try {
        const batch = []
        for (const file of files) {
          const data = await screenshot(file)
          if (!form.isConnected || !modal.open) return
          batch.push(data)
          if (
            data.length > (4 * 1024 * 1024 * 4) / 3 ||
            [...state.images, ...batch].reduce((n, x) => n + x.length, 0) > 16 * 1024 * 1024
          )
            throw Error('压缩后单张限 4 MB，合计限 12 MB。请删减截图。')
        }
        state.images.push(...batch)
        state.requestId = null
        status.textContent = '已添加 ' + batch.length + ' 张截图'
      } catch (e) {
        status.textContent = e instanceof DOMException ? '无法读取截图，请换一张图片。' : e.message
      } finally {
        processing = false
        if (submit) submit.disabled = false
        images()
      }
    }
    add.onclick = () => pick.click()
    pick.onchange = () => {
      const files = Array.from(pick.files)
      pick.value = ''
      if (files.length) attach(files)
    }
    const paste = (e) => {
      if (!pick.isConnected || !modal.open || zoom.open) return
      const files = Array.from(e.clipboardData.files)
      if (files.length) {
        e.preventDefault()
        attach(files)
      }
    }
    modal.addEventListener('paste', paste)
    modal.addEventListener(
      'close',
      () => {
        modal.removeEventListener('paste', paste)
        form.remove()
      },
      { once: true },
    )
    target(form, 'contact').onclick = () => {
      modal.close()
      prefs.show('contact')
    }
    target(form, 'copy').onclick = () => {
      const text = [
        state.type + ' · ' + state.summary,
        state.description,
        state.contact && '联系方式：' + state.contact,
        system(info),
      ]
        .filter(Boolean)
        .join('\n')
      copy(text, status, '已复制反馈文字' + (state.images.length ? '，请另附截图。' : ''))
    }
    target(form, 'clear').onclick = () => {
      if (!confirm('清空本次反馈文字和截图？')) return
      draft = null
      modal.close()
    }
    if (submit)
      form.onsubmit = async (e) => {
        e.preventDefault()
        if (processing || state.sending || !e.submitter) return
        if (!state.summary.trim() || !state.description.trim()) {
          status.textContent = '请填写概括和详细描述。'
          return
        }
        state.requestId ??= crypto.randomUUID()
        state.sending = true
        status.textContent = '正在提交…'
        for (const el of form.elements) el.disabled = true
        try {
          const { id } = await api.feedback('submit', {
            requestId: state.requestId,
            type: state.type,
            summary: state.summary,
            description: state.description,
            contact: state.contact,
            images: state.images,
          })
          draft = null
          const message = `已收到，谢谢你的反馈。反馈编号：${id}`
          if (form.isConnected && modal.open) form.textContent = message
          else notify(message)
        } catch {
          const message = '未确认收到反馈。内容已保留，请重试或复制后通过邮箱、微信联系。'
          status.textContent = message
          if (!form.isConnected || !modal.open) notify(message)
          for (const el of form.elements) el.disabled = false
          add.disabled = state.images.length === 9
          submit.textContent = '重试提交'
        } finally {
          state.sending = false
        }
      }
    else form.onsubmit = (e) => e.preventDefault()
    form.elements.summary.focus()
  }
  return { open, mount }
})()
