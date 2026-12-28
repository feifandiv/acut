// Only remember the last successful save in this window for the exact revision.
// The HTML and embedded pictures live exclusively at the user's chosen path.
const reportPaths = new Map()
const reportKey = () => JSON.stringify([file, snap.identity, snap.rev])
function reportStatus(preview = false) {
  const status = $('#reportStatus')
  if (!status) return
  const saved = reportPaths.get(reportKey())
  status.replaceChildren()
  if (!saved) {
    status.textContent = preview
      ? '预览 · 尚未保存。点「保存完整报告」才会生成带截图的 HTML 文件。'
      : '审片报告需另行保存，复制不会生成报告文件。'
    return
  }
  const location = document.createElement('span')
  location.textContent = '已保存完整报告：' + saved
  const reveal = document.createElement('button')
  reveal.type = 'button'
  reveal.className = 'small sub'
  reveal.textContent = '在访达中显示'
  reveal.onclick = async () => {
    try {
      await api.revealReport(saved)
    } catch {
      location.textContent = '无法显示报告，请检查文件是否已移动：' + saved
    }
  }
  status.append(location, reveal)
}

function report() {
  show(
    escTitle() + ' · 审片报告',
    '<div class="between"><div class="flex">' +
      choice('rf', { all: '全部批注', review: '待复核', fresh: '本轮新增', ok: '已确认' }, 'all') +
      '<small id="rc"></small></div>' +
      B('download', '保存完整报告', 'Download', 'primary small') +
      '</div><div id="reportStatus" role="status"></div>' +
      '<small class="muted">完整报告包含全部批注和截图，保存在你选择的位置，不随缓存清理。</small>' +
      '<div id="rows"></div>',
    true,
  )
  reportStatus(true)
  reportRows()
}
function escTitle() {
  return snap.state.name + (snap.state.cutNumber ? ' · 成片 ' + snap.state.cutNumber : '')
}
function reportTime(n) {
  const fps = n.captureFps || F
  return (
    '第 ' +
    esc(n.originRound || 1) +
    ' 轮 · ' +
    tc(n.captureFrame ?? n.originFrame ?? n.f, true, fps) +
    (n.captureEnd > n.captureFrame ? ' – ' + tc(n.captureEnd, true, fps) : '')
  )
}
function reportDetail(n) {
  return (
    '<details class="reportDetail"><summary>技术详情</summary>批注编号：' +
    esc(n.id) +
    '<br>来源修订：' +
    esc(n.captureRev ?? n.originRev ?? '未知') +
    '<br>审片记录修订：' +
    snap.rev +
    '</details>'
  )
}
function reportRows() {
  const a = notes.filter((n) => match(n, $('#rf').value))
  $('#rc').textContent = a.length + ' / ' + notes.length
  $('#rows').innerHTML =
    a
      .map(
        (n) =>
          '<article class="reportRow">' +
          shot(n, 'marked', '标注截图') +
          '<div><div class="between"><span class="mono accent">' +
          reportTime(n) +
          '</span>' +
          badge(n) +
          '</div><p>' +
          esc(n.text || '仅画面标记') +
          '</p>' +
          (n.reply ? '<p class="muted">回执 · ' + esc(n.reply) + '</p>' : '') +
          (n.reason ? '<p>打回意见 · ' + esc(n.reason) + '</p>' : '') +
          '<div class="flex">' +
          (n.images ? B('original:' + encodeURIComponent(n.id), '原图', 'Image', 'small sub') : '') +
          (prepared
            ? B('locate:' + encodeURIComponent(n.id), '定位', 'Crosshair', 'small sub') +
              B('detail:' + encodeURIComponent(n.id), '复核', 'ArrowRight', 'small flat')
            : '') +
          '</div>' +
          reportDetail(n) +
          '</div></article>',
      )
      .join('') || '当前筛选无批注'
}
async function download() {
  await busy('正在嵌入原图与标注图', async () => {
    const cards = []
    for (const n of notes) {
      $('#progress').textContent = cards.length + 1 + ' / ' + notes.length
      const img = async (k) =>
        '<img src="' + (await api.image(file, n.capture, k)) + '" alt="' + esc(k) + '">'
      const pictures = n.images
        ? (await img('marked')) +
          '<details><summary>原始画面</summary>' +
          (await img('original')) +
          '</details>'
        : '未保存或丢失截图'
      cards.push(
        '<article><div>' +
          pictures +
          '</div><section><strong>' +
          statuses[n.state] +
          '</strong><p>' +
          reportTime(n) +
          '　当前 ' +
          tc(n.f) +
          '</p><p>' +
          esc(n.text || '仅画面标记') +
          '</p>' +
          (n.reply ? '<p>回执 · ' + esc(n.reply) + '</p>' : '') +
          (n.reason ? '<p>打回 · ' + esc(n.reason) + '</p>' : '') +
          reportDetail(n) +
          '</section></article>',
      )
    }
    const html =
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acut · ' +
      esc(escTitle()) +
      '</title><style>body{background:#171716;color:#f4eee4;max-width:1050px;margin:auto;padding:4vw;font:16px/1.65 -apple-system,sans-serif}article{border-top:1px solid #393732;margin-top:22px;padding-top:24px;display:grid;grid-template-columns:1fr 1fr;gap:30px;break-inside:avoid}img{width:100%;border-radius:9px;max-height:560px;object-fit:contain}strong,summary{color:#ff966d}summary{cursor:pointer}p,section{overflow-wrap:anywhere;white-space:pre-wrap}@media(max-width:650px){article{display:block}}</style><h1>Acut　' +
      esc(escTitle()) +
      '</h1><p>审片报告 · ' +
      notes.length +
      ' 条批注 · 分:秒:帧</p><p>' +
      totals() +
      '</p>' +
      cards.join('') +
      '</html>'
    const saved = await api.report(file, html)
    if (saved) {
      reportPaths.set(reportKey(), saved)
      if ($('#rows')) $('#mtitle').textContent = escTitle() + ' · 已保存完整报告'
      reportStatus()
      $('#reportStatus')?.scrollIntoView({ block: 'nearest' })
    }
  })
}
