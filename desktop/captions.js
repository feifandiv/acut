const captions = (() => {
  let doc,
    key,
    selected = -1,
    player,
    observer,
    clock = 0
  function init(source) {
    pause()
    const revision = readonly ? snap.rev : 'current'
    const proofKey = (id) => 'acut.proof.v3.' + JSON.stringify([id, prepared.id, snap.state.cutNumber || 0, revision])
    key = proofKey(snap.identity || file)
    const paths = [file, ...(source.origins || [])]
    const saved = (keys) => JSON.parse(keys.map(k => localStorage.getItem(k)).find(Boolean) || 'null')
    const legacy = saved(paths.map(p => 'acut.text.' + JSON.stringify([p, prepared.id, revision])))
    const cached = saved([key, ...paths.map(proofKey)])
    const same = (a, b) =>
      a.length === b.length && a.every((r, i) => r.text === b[i].text && r.at === b[i].at)
    const manual = legacy?.kind === '导入字幕' && !source.rows.length
    const base = manual ? legacy.source : source.rows
    const rows = base.map((r, i) => ({ ...r, ids: [i] }))
    doc = { source: rows, rows: clone(rows), origin: source.origin || '导入字幕', warning: source.warning }
    if (cached && (same(cached.source, rows) || (!rows.length && cached.origin === '导入字幕'))) doc = cached
    else if (legacy && legacy.kind !== '示例字幕' && same(legacy.source, rows) && rows.length) {
      doc.rows = legacy.rows.map((r, i) => {
        const index = r.at == null ? i : rows.findIndex((o) => o.at === r.at)
        const j = index >= 0 && index < rows.length ? index : Math.min(i, rows.length - 1)
        return { ...rows[j], text: r.text }
      })
    }
    selected = -1
  }
  function persist() {
    if (readonly) return
    try {
      localStorage.setItem(key, JSON.stringify(doc))
      $('#captionStatus').textContent = '校对稿已在本机保存'
    } catch {
      $('#captionStatus').textContent = '本机空间不足，请复制校对稿'
    }
  }
  function edits() {
    if (!doc?.source.length) return []
    const groups = []
    for (let i = 0; i < doc.source.length;) {
      let end = i,
        chosen = []
      for (const r of doc.rows) {
        if (r.ids[0] > end) break
        if (r.ids.at(-1) >= i) {
          chosen.push(r)
          end = Math.max(end, r.ids.at(-1))
        }
      }
      const source = doc.source.slice(i, end + 1),
        before = source.map((r) => r.text),
        after = chosen.map((r) => r.text)
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        const item = {
          id: 'S' + (i + 1),
          lines: source.map((_, k) => i + k + 1),
          from: source[0].at,
          to: source.at(-1).end,
          before,
          after,
        }
        groups.push(item)
      }
      i = end + 1
    }
    return groups
  }
  function packet() {
    return {
      media: prepared?.id,
      origin: doc?.origin,
      edits: edits(),
      timings: doc?.source.map((r) => [r.at, r.end]) || [],
    }
  }
  function focusLine(i, pos) {
    const input = $('.captionInput[data-index="' + i + '"]')
    input.focus({ preventScroll: true })
    input.setSelectionRange(pos, pos)
    input.scrollIntoView({ block: 'nearest' })
  }
  function atFrame(f) {
    let index = -1
    for (const [i, row] of doc.rows.entries()) {
      if (row.at == null) continue
      if (row.at > f) break
      if (f < (row.end ?? duration()) && doc.rows[index]?.at !== row.at) index = i
    }
    return index
  }
  function paint(scroll = false) {
    const r = doc.rows[selected]
    $$('.cue.active').forEach((el) => el.classList.remove('active'))
    const el = $('.captionInput[data-index="' + selected + '"]')
    el?.parentElement.classList.add('active')
    if (scroll && el) el.scrollIntoView({ block: 'nearest' })
    $('#captionIndex').textContent = (r ? '第 ' + (selected + 1) + ' 句 · ' : '') + tc(frame)
    $('#captionCount').textContent = doc.source.length
      ? '本片字幕 · ' + doc.rows.length + ' 句'
      : '暂无本片字幕'
    $('#captionText').textContent = r
      ? r.text || '（本句为空）'
      : doc.source.length
        ? '此帧没有字幕'
        : '没有匹配本版的字幕稿'
    $('#captionText').hidden = !player.paused
    $('#captionLabel').textContent = player.paused
      ? '校对稿预览 · 不会改成片'
      : '正在播放原片 · 保留原声和原字幕'
    const btn = $('[data-act=captionPlay]')
    btn.innerHTML = I(player.paused ? 'Play' : 'Pause') + (player.paused ? '播放原片' : '暂停')
    $('#captionTime').textContent = tc(frame) + ' / ' + tc(duration())
    $('#captionSeek').value = frame
  }
  function seek(f, follow = true) {
    frame = Math.max(0, Math.min(duration() - 1, f))
    if (follow) selected = atFrame(frame)
    if (preview.pending(prepared)) {
      player.hidden = true
      $('#captionIndex').textContent = '正在准备此帧'
      return
    }
    player.hidden = false
    player.currentTime = (frame + 0.25) / F
    paint(follow)
  }
  function active(i) {
    pause()
    selected = i
    seek(doc.rows[i]?.at ?? frame, false)
  }
  function tick(_, meta) {
    if (!player || player.paused || tab !== 'proof') return
    frame = Math.min(duration() - 1, Math.round(meta.mediaTime * F))
    const i = atFrame(frame)
    if (i !== selected) {
      selected = i
      paint(true)
    }
    $('#captionTime').textContent = tc(frame) + ' / ' + tc(duration())
    $('#captionSeek').value = frame
    $('#captionIndex').textContent = (selected >= 0 ? '第 ' + (selected + 1) + ' 句 · ' : '') + tc(frame)
    clock = player.requestVideoFrameCallback(tick)
  }
  function pause() {
    if (!player) return
    if (clock) player.cancelVideoFrameCallback(clock)
    clock = 0
    player.pause()
    if (player.isConnected && $('#captionText')) paint()
  }
  function leave() {
    pause()
    observer?.disconnect()
    if (player) {
      player.onloadedmetadata = player.onended = null
      player.removeAttribute('src')
      player.load()
      player = null
    }
  }
  function update() {
    const a = $('#captionFind').value,
      b = $('#captionNew').value
    const count = a ? doc.rows.reduce((sum, r) => sum + r.text.split(a).length - 1, 0) : 0
    const msg = !a
      ? '请先输入查找词或选中字幕文字。'
      : !count
        ? '全篇没有找到这个词。'
        : a === b
          ? '替换前后相同。'
          : b === ''
            ? '将删除全篇 ' + count + ' 处「' + a + '」'
            : /^\s+$/.test(b)
              ? '将替换为空格，每处 ' + b.length + ' 个。'
              : '将替换全篇 ' + count + ' 处。'
    $('#captionMatches').textContent = '全篇 ' + count + ' 处'
    const btn = $('[data-act=captionReplace]')
    btn.disabled = readonly || !count || a === b
    btn.dataset.hint = msg
    $('#captionHelp').textContent = msg
    return count
  }
  function redraw() {
    $('#cues').innerHTML = doc.rows
      .map(
        (l, i) =>
          '<label class="cue"><span>' +
          pad(i + 1) +
          '</span><input class="captionInput" type="text" data-index="' +
          i +
          '" value="' +
          esc(l.text) +
          '" aria-label="第 ' +
          (i + 1) +
          ' 句字幕" spellcheck="false" autocomplete="off" ' +
          (readonly ? 'readonly' : '') +
          '></label>',
      )
      .join('')
    paint()
    update()
  }
  function render() {
    leave()
    $('#workspace').className = 'captionPage'
    $('#main').innerHTML =
      '<div class="captionTop between"><h2>常规字幕校对</h2><small>独立文字稿 · 不改时间码</small></div><div class="captionStage"><div class="captionFrame" style="aspect-ratio:' +
      W +
      '/' +
      H +
      '"><video playsinline preload="auto"></video><div id="captionIndex"></div></div></div><div class="captionFoot"><small id="captionLabel"></small><div id="captionText" aria-live="polite"></div><div class="flex cueControls">' +
      B('captionPlay', '播放原片', 'Play', 'sub small') +
      B('captionPrev', '', 'StepBack', 'icon flat', '上一帧') +
      B('captionNext', '', 'StepForward', 'icon flat', '下一帧') +
      '<input type="range" min="0" max="' +
      (duration() - 1) +
      '" id="captionSeek" aria-label="字幕预览时间"><span class="mono" id="captionTime"></span></div></div>'
    const stage = $('.captionStage'),
      box = $('.captionFrame')
    const fit = () => {
      const scale = Math.min(stage.clientWidth / W, stage.clientHeight / H)
      box.style.width = W * scale + 'px'
      box.style.height = H * scale + 'px'
    }
    observer = new ResizeObserver(fit)
    observer.observe(stage)
    fit()
    player = $('.captionFrame video')
    selected = atFrame(frame)
    if (selected < 0 && doc.rows.length && !doc.rows.some((r) => r.at != null)) selected = 0
    const empty = !doc.rows.length
    $('#side').innerHTML =
      '<div class="captionTop between"><div><h2>字幕校对</h2><small id="captionCount"></small></div><div class="flex">' +
      (readonly
        ? '<small>历史只读</small>'
        : empty
          ? B('captionImport', '导入文字', 'FileText', 'sub small')
          : B('captionReset', '还原原稿', 'RotateCcw', 'flat small')) +
      '</div></div><div class="bulk" ' +
      (empty ? 'hidden' : '') +
      '><div class="between"><b>批量替换</b><small id="captionMatches" class="accent"></small></div><div class="flex"><input id="captionFind" aria-label="要替换的词" placeholder="选中文字"><span>改成</span><input id="captionNew" aria-label="新词" placeholder="留空即删除">' +
      B('captionReplace', '确认替换', '', 'primary small') +
      '</div><small id="captionHelp"></small></div><div id="cues"></div><div class="between captionFoot"><small id="captionStatus"></small>' +
      (!empty ? B('captionCopy', '复制文字稿', 'Copy', 'sub small') : '') +
      '</div>'
    $('#captionStatus').textContent = empty
      ? '仅播放原片，未生成示例文字。'
      : doc.origin + ' · 回车拆分，行首退格合并'
    const cues = $('#cues')
    $('#captionSeek').oninput = (e) => {
      pause()
      seek(+e.target.value)
    }
    $('#captionFind').oninput = $('#captionNew').oninput = update
    cues.addEventListener('focusin', (e) => active(+e.target.dataset.index))
    cues.onclick = (e) => {
      if (e.target.matches('.captionInput') && (selected !== +e.target.dataset.index || !player.paused))
        active(+e.target.dataset.index)
    }
    cues.oninput = (e) => {
      if (readonly) return
      pause()
      selected = +e.target.dataset.index
      doc.rows[selected].text = e.target.value
      paint()
      update()
      persist()
    }
    const capture = (e) => {
      const el = e.target
      if (!el.matches('.captionInput')) return
      const word = el.value.slice(el.selectionStart, el.selectionEnd)
      if (!word || word === $('#captionFind').value) return
      $('#captionFind').value = word
      $('#captionNew').value = ''
      update()
    }
    cues.addEventListener('select', capture, true)
    cues.onmouseup = cues.onkeyup = capture
    cues.onkeydown = (e) => {
      if (readonly || e.isComposing || e.keyCode === 229) return
      const el = e.target,
        pos = el.selectionStart,
        i = +el.dataset.index
      if (pos !== el.selectionEnd) return
      if (e.key === 'Enter') {
        e.preventDefault()
        if (pos === 0 || pos === el.value.length) return
        const row = doc.rows[i]
        doc.rows.splice(i, 1, { ...row, text: el.value.slice(0, pos) }, { ...row, text: el.value.slice(pos) })
        selected = i + 1
        redraw()
        focusLine(selected, 0)
        persist()
      } else if (e.key === 'Backspace' && pos === 0) {
        e.preventDefault()
        if (!i) return
        const prev = doc.rows[i - 1],
          at = prev.text.length
        prev.text += el.value
        prev.end = doc.rows[i].end
        prev.ids = [...new Set([...prev.ids, ...doc.rows[i].ids])]
        doc.rows.splice(i, 1)
        selected = i - 1
        redraw()
        focusLine(selected, at)
        persist()
      }
    }
    redraw()
    if (empty)
      cues.innerHTML =
        '<div class="startEmpty"><h2>这次没带字幕稿</h2><p>' +
        esc(doc.warning || '可播放原片。') +
        '需要校对时，请导入本片的 SRT、VTT 或文字稿。</p></div>'
    else $('.cue.active')?.scrollIntoView({ block: 'nearest' })
    player.onloadedmetadata = () => seek(frame, false)
    player.onended = () => {
      pause()
      seek(Math.min(duration() - 1, (prepared.available || duration()) - 1))
    }
    player.src = prepared.url
  }
  function parse(raw) {
    const out = []
    const text = raw.replace(/^\uFEFF/, '').replace(/\r/g, '')
    if (!text.includes('-->'))
      return text
        .split('\n')
        .filter((t) => t.trim())
        .map((text) => ({ text }))
    const time = (part) => {
      const m = part.trim().match(/^(?:(\d+):)?(\d\d):(\d\d)[.,](\d{1,3})/)
      if (!m) throw Error('字幕时间格式无效')
      return Math.round(
        (Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number('0.' + m[4])) * F,
      )
    }
    for (const block of text.split(/\n[ \t]*\n/)) {
      const lines = block.split('\n'),
        i = lines.findIndex((x) => x.includes('-->'))
      if (i < 0) continue
      const [at, end] = lines[i].split('-->').map(time)
      if (end <= at || at >= duration() || end > duration() + 2 || at < (out.at(-1)?.at || 0))
        throw Error('字幕时间与本片不匹配')
      const body = lines
        .slice(i + 1)
        .filter(Boolean)
        .join(' ')
      if (body.trim()) out.push({ at, end, text: body })
    }
    return out
  }
  async function action(act) {
    if (!player) return
    if (act === 'captionPlay') {
      if (!player.paused) return pause()
      if (preview.pending(prepared)) return notify('这段视频正在准备')
      const start = doc.rows[selected]?.at
      seek(start ?? (frame >= duration() - 1 ? 0 : frame), false)
      await player.play()
      clock = player.requestVideoFrameCallback(tick)
      paint()
      return
    }
    if (act === 'captionPrev' || act === 'captionNext') {
      pause()
      seek(frame + (act === 'captionPrev' ? -1 : 1))
      return
    }
    if (act === 'captionCopy') {
      await api.copy(doc.rows.map((r) => r.text).join('\n'))
      notify('已复制 ' + doc.rows.length + ' 句校对稿')
      return
    }
    if (readonly) return
    pause()
    if (act === 'captionImport') {
      show(
        '导入本片字幕',
        '<p>导入本版带时间的 SRT、VTT，或粘贴一行一句的文字。纯文字没有时间信息。</p><input id="captionFile" type="file" accept=".txt,.srt,.vtt"><textarea id="captionPaste" rows="7" aria-label="字幕正文"></textarea>' +
          B('captionLoad', '使用这份文字稿', 'Check', 'primary'),
      )
      $('#captionFile').onchange = async (e) => {
        const f = e.target.files[0]
        if (f) $('#captionPaste').value = await f.text()
      }
    } else if (act === 'captionLoad') {
      const rows = parse($('#captionPaste').value).map((r, i) => ({ ...r, ids: [i] }))
      if (!rows.length) throw Error('请提供有正文的字幕')
      modal.close()
      doc = { source: rows, rows: clone(rows), origin: '导入字幕' }
      render()
      persist()
    } else if (act === 'captionReset') {
      if (confirm('还原本页文字，丢弃当前校对修改？')) {
        doc.rows = clone(doc.source)
        render()
        persist()
      }
    } else if (act === 'captionReplace') {
      const count = update()
      if ($('[data-act=captionReplace]').disabled) return
      const to = $('#captionNew').value,
        from = $('#captionFind').value
      for (const row of doc.rows) row.text = row.text.split(from).join(to)
      redraw()
      persist()
      $('#captionHelp').textContent =
        (to === '' ? '已删除 ' : /^\s+$/.test(to) ? '已替换为空格 ' : '已替换 ') + count + ' 处。'
      notify($('#captionHelp').textContent)
    }
  }
  function refresh() {
    if (tab === 'proof' && player?.isConnected) player.src = prepared.url
  }
  return { init, render, action, refresh, packet, leave, pause }
})()
