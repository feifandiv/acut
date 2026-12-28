const handoff = (() => {
  let bundle, proof, base, answers
  const labels = {
    note: '审片台 · 新意见',
    return: '审片台 · 打回',
    newHere: '审片台 · 新问题',
    subtitle: '字幕校对',
    merged: '合并意见',
  }
  const when = (x) => (x.start == null ? '无时间码' : tc(x.start))
  const safeText = (t) => esc(t || '仅画面标记').replaceAll(' ', '&nbsp;')
  function conflict(g, i) {
    return (
      '<section class="conflict" data-conflict="' +
      g.key +
      '"><h3>第 ' +
      (i + 1) +
      ' 处 · ' +
      when(g.options[0]) +
      '</h3><div class="conflictChoices">' +
      g.options
        .map(
          (o) =>
            '<label><input type="radio" name="decision' +
            i +
            '" value="' +
            esc(o.key) +
            '"><b>' +
            labels[o.category] +
            ' · ' +
            when(o) +
            '</b><p>' +
            safeText(o.text) +
            '</p></label>',
        )
        .join('') +
      '</div>' +
      '<label><input type="radio" name="decision' +
      i +
      '" value="custom">合成一句</label>　<label><input type="radio" name="decision' +
      i +
      '" value="hold">这次先不交</label>' +
      '<textarea rows="2" placeholder="写下这一处唯一的修改要求" aria-label="合并意见"></textarea></section>'
    )
  }
  async function build() {
    bundle = await call('reviewBatch', { rev: base, proof, answers })
    const { tasks, conflicts, held } = bundle
    if (conflicts.length) {
      show(
        '交给 AI 修改 · 有 ' + conflicts.length + ' 处需要确认',
        '<p>同一位置的意见可能冲突。请选择一项、合并说明或暂缓，这些决定只用于交接，不改原稿。</p>' +
          conflicts.map(conflict).join('') +
          '<div class="between decisionBar"><small id="decisionStatus" class="muted">未确认的内容不会进入交接文件。</small>' +
          B('resolveBundle', '核对后生成清单', 'Check', 'primary') +
          '</div>',
        true,
      )
      for (const t of $$('.conflict textarea'))
        t.oninput = () => (t.closest('.conflict').querySelector('[value=custom]').checked = true)
      return
    }
    if (!tasks.length) {
      show(
        '交给 AI 修改',
        '<p>' +
          (held.length ? '本次已暂缓 ' + held.length + ' 处。' : '目前没有待交给 AI 的新意见。') +
          '</p><p class="muted">已交接、已确认与待复核的内容不会重复发送。</p>',
      )
      return
    }
    const cli = await api.agentCommand(file)
    const instruction =
      '请读取「' +
      bundle.path +
      '」中第 ' +
      bundle.round +
      ' 轮的 ' +
      tasks.length +
      ' 条任务，先核对审片记录修订（' +
      cli +
      ' \'{"limit":10}\'）。仅按 tasks 的最终意见执行，保留原版和人工锁。按字幕原句与终稿重出字幕，逐条保留证据编号。' +
      (tasks.some((t) => t.markOnly)
        ? 'markOnly 表示只标了画面，先看标记图，意图不明用 clarify 追问，不擅自修改。'
        : '') +
      '交新版时用 submit_review 核对本版指纹，带上本版实际字幕 subtitles 或 manifest，检查回执 subtitleCount 和每个旧编号的 replies，注明新版 frame、修改内容与重定位原因，无法定位用 clarify 明说。交审后只列出回执，不自动打开片子。'
    show(
      '交给 AI 修改 · 第 ' + bundle.round + ' 轮',
      '<section class="handoffSummary"><h3>' +
        esc(escTitle()) +
        '</h3><b class="accent">' +
        tasks.filter((t) => t.category !== 'subtitle').length +
        ' 条修改 · ' +
        bundle.captions.length +
        ' 处字幕终稿 · ' +
        held.length +
        ' 处暂缓' +
        (bundle.missing ? ' · ' + bundle.missing + ' 条缺图' : '') +
        '</b></section><div class="taskList" tabindex="0" aria-label="本轮修改意见">' +
        tasks
          .map(
            (t) =>
              '<article><div class="between"><b>' +
              labels[t.category] +
              '</b><small>' +
              (t.frame == null ? '' : tc(t.frame)) +
              (t.captionLines.length ? ' · 第 ' + t.captionLines.join('、') + ' 句' : '') +
              '</small></div><p>' +
              safeText(t.instruction) +
              '</p></article>',
          )
          .join('') +
        '</div><div class="handoffPrimary between">' +
        '<span>软件不会自己发送，请把复制的内容交给你的剪辑 AI。</span>' +
        B('copy', '复制给 AI', 'Copy', 'primary') +
        '</div><p id="handoffFeedback" role="status"></p>' +
        '<details id="handoffDetails"><summary>给 AI 的详细要求（不用自己改）</summary>' +
        '<textarea id="prompt" aria-label="给 AI 的详细要求" readonly rows="5">' +
        esc(instruction) +
        '</textarea><small>来源编号</small><ol>' +
        tasks
          .map(
            (t) => '<li>' + t.sources.map((x) => labels[x.category] + ' ' + esc(x.id)).join(' · ') + '</li>',
          )
          .join('') +
        '</ol></details><div class="handoffSecondary between"><small>实际交给 AI 后，再标记已交接。</small>' +
        B('submitted', '标记已交接', 'Check', 'sub small') +
        '</div>' +
        (notes.length
          ? '<div class="handoffSecondary between"><div id="reportStatus" role="status"></div>' +
            B('download', '保存审片报告', 'Download', 'sub small') +
            '</div>'
          : ''),
    )
    reportStatus()
  }
  async function copy() {
    const status = $('#handoffFeedback')
    const prompt = $('#prompt')
    if (!status || !prompt) return
    try {
      await api.copy(prompt.value)
      status.className = 'ok'
      status.textContent = '已复制完整要求，请粘贴给剪辑 AI。'
    } catch {
      status.className = 'bad'
      status.textContent = '复制失败，请重试或选中下方详细要求手动复制。'
      if (prompt.isConnected) {
        prompt.closest('details').open = true
        prompt.select()
      }
    }
  }
  async function open() {
    proof = captions.packet()
    base = snap.rev
    answers = {}
    return build()
  }
  async function resolve() {
    for (const box of $$('.conflict')) {
      const choice = box.querySelector('input:checked')
      const text = box.querySelector('textarea').value.trim()
      if (!choice || (choice.value === 'custom' && !text)) {
        $('#decisionStatus').textContent = '请确认每处意见，也可选择本次暂缓。'
        box.scrollIntoView({ block: 'center' })
        return
      }
      answers[box.dataset.conflict] = { key: choice.value, text }
    }
    return build()
  }
  async function submit() {
    if (!bundle?.path || base !== snap.rev) throw Error('请重新生成本轮清单')
    await commit([{ op: 'reviewSubmit', ids: bundle.ids, tokens: bundle.tokens }], '确认本轮已交接')
  }
  return { show: open, resolve, submit, copy }
})()
