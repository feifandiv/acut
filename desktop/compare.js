// Review decisions and evidence live next to the selected note on the desk.
const verification = (() => {
  let lastAccept = -Infinity
  function location(n) {
    const located = !!n.locatedBy && !n.approximate
    const old = tc(n.captureFrame ?? n.originFrame, true, n.captureFps || F)
    const now = tc(n.f) + (n.end > n.f ? ' – ' + tc(n.end) : '')
    const status = located
      ? n.locatedBy === 'Agent'
        ? 'AI 已定位'
        : '历史人工记录'
      : n.suggestedBy
        ? n.suggestedBy + '匹配的参考位置，未经 AI 定位'
        : n.state === 'ok'
          ? '未记录新版定位'
          : '尚无新版定位，仍可直接确认或打回'
    return { old, now, located, status }
  }
  const group = (n) => (n.state === 'ok' ? 2 : ['sent', 'back'].includes(n.state) ? 1 : 0)
  const needs = (n) => n.state === 'review'
  const reviewable = (n) =>
    needs(n) ||
    n.state === 'ask' ||
    n.state === 'ok' ||
    n.state === 'back' ||
    (n.state === 'sent' && n.reason) ||
    !isFresh(n)
  function panel(n) {
    if (!n || !reviewable(n)) return ''
    const l = location(n)
    const actions = readonly
      ? ''
      : n.state === 'ok'
        ? B('reopen', '重新打开', 'RotateCcw', 'sub small')
        : B('reject', l.located || group(n) === 1 ? '打回' : '打回请 AI 定位', 'Undo2', 'sub small') +
          B(
            'accept',
            '确认解决',
            'Check',
            'primary small',
            l.located ? '确认这条意见已解决' : '这条已经解决，不用改，也不要求定位',
          )
    const link = n.images
      ? '<button class="proofThumb" data-act="original:' +
        encodeURIComponent(n.id) +
        '" aria-label="查看当时的原图"><img alt="当时的画面" src="' +
        shotPath(n, 'original') +
        '"></button>'
      : ''
    return (
      '<div class="reviewDetail"><div class="between"><h3>第 ' +
      n.originRound +
      ' 轮 · ' +
      l.old +
      '</h3>' +
      badge(n) +
      '</div>' +
      '<div class="reviewInfo"><div class="proofRow">' +
      link +
      '<div><small>原位置 ' +
      l.old +
      (l.located ? ' → 新版 ' : ' · 参考 ') +
      l.now +
      '</small><div class="reviewLocation">' +
      esc(l.status) +
      '</div></div></div>' +
      '<p>' +
      esc(n.text || '仅画面标记') +
      '</p>' +
      (n.reply
        ? '<p class="returnText"><b>' +
          (isImportNotice(n) ? '换片提示' : '回执') +
          '</b>　' +
          esc(n.reply) +
          '</p>'
        : '') +
      (n.locationReason ? '<p class="returnText">' + esc(n.locationReason) + '</p>' : '') +
      (n.reason ? '<p class="returnText">打回意见　' + esc(n.reason) + '</p>' : '') +
      (n.resolution ? '<p class="returnText">' + esc(n.resolution.basis) + '</p>' : '') +
      '</div>' +
      '<div class="between reviewDecision">' +
      (n.images
        ? B('contrast', '画面对照', 'Columns2', 'small flat', '查看当时的画面与现在这一帧')
        : '<small>未留存原图</small>') +
      '<div class="flex">' +
      actions +
      '</div></div></div>'
    )
  }
  async function contrast(n) {
    if (!n?.images) return
    const picture = frame
    const old = location(n).old
    show(
      '画面对照',
      '<div class="pair"><figure><figcaption>当时的画面 · ' +
        old +
        '</figcaption>' +
        shot(n, 'marked', '旧版标记图') +
        '</figure><figure><figcaption>现在这一帧 · ' +
        tc(picture) +
        '</figcaption><div id="latest">正在读取…</div></figure></div><figure id="splitview"></figure>',
      true,
    )
    await compare({ ...n, f: picture, end: picture })
  }
  async function accept(n) {
    if (!n || !reviewable(n) || n.state === 'ok' || performance.now() - lastAccept < 420) return
    lastAccept = performance.now()
    pause()
    const orderedAll = notes.slice().sort(timeOrder)
    const index = orderedAll.findIndex((x) => x.id === n.id)
    const next = orderedAll
      .slice(index + 1)
      .concat(orderedAll.slice(0, index))
      .find(needs)
    const withoutLocation = !location(n).located
    const op = { op: 'noteStatus', id: n.id, status: 'resolved', withoutLocation }
    await commit(
      [op],
      withoutLocation ? '用户确认已解决，不要求定位 · ' + n.id : '确认解决 · ' + n.id,
      next?.id || null,
    )
    lastAccept = performance.now()
    if (next && !match(next, filter)) {
      filter = 'all'
      side()
    }
    if (!notes.some(needs) && !notes.some((m) => m.state === 'ask')) notify('本轮待复核已清完')
    focusDesk()
  }
  return {
    panel,
    reviewable,
    group,
    accept,
    contrast,
    reset() {
      lastAccept = -Infinity
    },
  }
})()
