const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { _electron } = require('playwright')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-desk104-')))
  process.env.ACUT_HOME = home
  console.log(home)
  const { dispatch } = require('../cli.cjs')
  const { ffmpeg, digest } = require('../engine/media.cjs')
  const project = path.join(home, '长片名与大字窗口适配测试.acut')
  const movie = path.join(home, '片段.mp4')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=640x360:r=25:d=4',
    '-pix_fmt',
    'yuv420p',
    movie,
  ])
  const run = (action, params = {}) => dispatch(project, { action, ...params }, 'human')
  run('submit_review', { movie, requestId: 'first' })
  assert.throws(
    () => run('apply', { base: 1, ops: [{ op: 'annotate', id: 'blank', frame: 0, text: '  ' }] }),
    /请填写批注/,
  )
  assert.equal(run('head'), 1)
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home],
    env: { ...process.env, ACUT_HOME: home },
    timeout: 30000,
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.setDefaultTimeout(9000)
  const $ = (s) => page.locator(s)
  const button = (a) => $(`[data-act="${a}"]:visible`).first()
  const click = (a) => button(a).click()
  // The popover is shared. Read its text only while it belongs to this control,
  // not to a previous hover or a button replaced by the initial desk render.
  async function hoverHint(control) {
    const until = Date.now() + 9000
    do {
      await page.mouse.move(1, 80)
      await control.hover()
      const text = await control.evaluate(async (el) => {
        const hint = document.querySelector('#controlHint')
        const end = performance.now() + 750
        while (el.isConnected && performance.now() < end) {
          if (el.getAttribute('aria-describedby') === hint.id && hint.matches(':popover-open'))
            return hint.textContent
          await new Promise((resolve) => requestAnimationFrame(resolve))
        }
      })
      if (text) return text
    } while (Date.now() < until)
    throw Error('指定控件未显示悬浮提示：' + control)
  }
  const ready = (rev) =>
    page.waitForFunction(
      (rev) =>
        snap?.rev === rev &&
        prepared &&
        !preview.opening &&
        !saving &&
        !committing &&
        !video.seeking &&
        document.querySelector('#frame'),
      rev,
    )
  const back = async () => {
    await click('menu')
    await click('home')
    await button('enter:0').waitFor()
  }
  try {
    await click('decide:0')
    await page.waitForFunction(() => rows[0]?.approval?.approved)
    await click('enter:0')
    await ready(1)
    assert.match(await $('#deskApproval').innerText(), /已通过/)
    const approval = await page.evaluate(() => deskDecision.approval)
    const by = await hoverHint($('#deskApproval .ok'))
    assert(by.includes(approval.actor))
    assert.match(by, /\d+:\d+/)
    assert.equal(await $('[data-act=reload]').count(), 1)
    assert.equal(await button('replace').innerText(), '导入修改后的成片')
    assert.equal(await $('#currentRev').count(), 0)
    assert(await button('report').isDisabled())
    assert.match(await hoverHint(button('report')), /保存一条后/)
    await click('tab:agent')
    assert.match(await $('#main').innerText(), /这条片子还没有批注/)
    assert.doesNotMatch(await $('#workspace').innerText(), /点击「新增」|暂停后在画面上标记/)
    await $('#main [data-act="tab:desk"]').click()
    await ready(1)
    await $('#memo').fill('   ')
    assert(await button('save').isDisabled())
    assert(await button('cancel').isDisabled())
    await $('#memo').press('Enter')
    assert.equal(run('head'), 1)
    await click('tool:rect')
    const frameBox = await $('#frame').boundingBox()
    await page.mouse.move(frameBox.x + 40, frameBox.y + 25)
    await page.mouse.down()
    await page.mouse.move(frameBox.x + 180, frameBox.y + 105, { steps: 5 })
    await page.mouse.up()
    assert(await button('save').isEnabled())
    await click('save')
    await ready(2)
    assert.equal(await $('#saved').textContent(), '已保存')
    assert(await button('save').isDisabled())
    assert(await button('cancel').isDisabled())
    assert(await button('report').isEnabled())
    const n = run('annotations').annotations[0]
    assert.equal(n.text, '')
    assert.equal(n.shapes.length, 1)
    assert.notEqual(digest(n.images.original), digest(n.images.marked))
    assert.match(await $('#deskApproval').innerText(), /另有 1 条未处理/)
    await $('#memo').fill('先改成文字')
    assert(await button('save').isEnabled())
    await $('#memo').fill('')
    assert(await button('save').isDisabled())
    await $('#scope').selectOption('range')
    assert(await button('save').isEnabled())
    await $('#scope').selectOption('point')
    assert(await button('save').isDisabled())
    await click('clear')
    assert(await button('save').isDisabled())
    assert(await button('cancel').isEnabled())
    await click('cancel')
    await ready(2)
    await click('tab:agent')
    const view = await $('#main').innerText()
    for (const text of ['原始帧', '你的标记', '仅画面标记', '来源位置', '为什么这样判断', '技术详情'])
      assert(view.includes(text))
    assert(!view.includes(n.id.slice(0, 8)))
    await click('raw')
    assert.equal(JSON.parse(await $('#rawData').textContent()).id, n.id)
    await click('close')
    await click('tab:desk')
    await click('send')
    await $('#prompt').waitFor({ state: 'attached' })
    const manifest = JSON.parse(
      fs.readFileSync((await $('#prompt').inputValue()).match(/「(.*?)」/)[1], 'utf8'),
    )
    assert.equal(manifest.tasks.length, 1)
    assert.equal(manifest.tasks[0].instruction, '')
    assert.equal(manifest.tasks[0].markOnly, true)
    assert.deepEqual(manifest.tasks[0].annotationIds, [n.id])
    assert.deepEqual(manifest.annotations[0].shapes, n.shapes)
    const pair = require('../engine/feedback.cjs').build([n, { ...n, id: 'another' }])
    assert.equal(pair.tasks.length, 2)
    assert.deepEqual(pair.conflicts, [])
    await click('submitted')
    await ready(3)
    assert.equal(run('annotations').annotations[0].status, 'sent')
    run('apply', {
      base: 3,
      ops: Array.from({ length: 11 }, (_, index) => ({
        op: 'annotate',
        id: 'n' + index,
        frame: index + 2,
        text: '意见 ' + index,
      })),
    })
    run('apply', {
      base: 4,
      ops: [
        { op: 'respond', id: n.id, frame: 1, response: '位置已核对' },
        { op: 'respond', id: 'n0', clarify: true, response: '请确认' },
        { op: 'noteStatus', id: 'n1', status: 'resolved' },
        { op: 'noteStatus', id: 'n2', status: 'back', reason: '还需调整' },
      ],
    })
    await click('reload')
    await ready(5)
    assert.match(await $('#toast').innerText(), /2 条新回执/)
    assert.equal(await $('.filters button').count(), 3)
    assert.deepEqual(
      await $('.division').evaluateAll((nodes) => nodes.map((el) => el.firstChild.nodeValue)),
      ['等你处理', '等 AI 回复', '已确认'],
    )
    assert.equal(await $('.note .sask').innerText(), '等你确认')
    assert.equal(await $('.note .sok').innerText(), '已确认')
    assert.match(await $('#deskApproval').innerText(), /另有 11 条未处理/)
    await click('reload')
    await page.waitForFunction(() => document.querySelector('#toast').textContent === '已是最新')
    await ready(5)
    await page.evaluate(() => {
      document.documentElement.dataset.textSize = 'large'
    })
    for (const size of [
      [1040, 690],
      [1200, 750],
      [1280, 800],
      [1281, 800],
    ]) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), size)
      await page.waitForFunction((width) => innerWidth === width, size[0])
      await $('#sort').selectOption('desc')
      const metrics = await page.evaluate(() => {
        const h = document.querySelector('.sidehead h2')
        const widths = ['#head', '.topline', '.sidehead .between', '.filters', '#editor .between'].map(
          (s) => {
            const el = document.querySelector(s)
            return [s, el.scrollWidth - el.clientWidth]
          },
        )
        return { widths, lines: h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight) }
      })
      console.log(size, metrics)
      assert(metrics.lines < 1.1 && metrics.widths.every(([, overflow]) => overflow <= 1))
    }
    await click('filter:review')
    assert.equal(await $('.note').count(), 1)
    await click('filter:all')
    await click('pick:n3')
    await $('#memo').fill('不丢未保存输入')
    await click('revokeApproval')
    await $('#deskApproval').waitFor({ state: 'detached' })
    assert.equal(await $('#memo').inputValue(), '不丢未保存输入')
    assert.equal(run('head'), 5)
    await click('cancel')
    await back()
    assert.equal(await button('decide:0').innerText(), '通过')
    await click('history:0')
    await $('.autoSaves summary').waitFor()
    assert.equal(await $('.historyDecision').count(), 2)
    await $('.autoSaves summary').click()
    await $('.revisionEntry [data-act="past:0-2"]').click()
    await ready(2)
    assert.equal(await $('#deskApproval').count(), 0)
    assert(await button('send').isDisabled())
    assert.equal(await $('[data-act=reload]').count(), 0)
    await click('latest')
    await ready(5)
    const second = path.join(home, '第二版.mp4')
    execFileSync(ffmpeg, ['-v', 'error', '-i', movie, '-vf', 'hflip', second])
    run('submit_review', {
      base: 5,
      movie: second,
      requestId: 'second',
      replies: [{ id: n.id, frame: 2, response: '已重新定位' }],
    })
    await click('reload')
    await ready(6)
    assert.match(await $('#toast').innerText(), /已读取 1 条新回执/)
    assert.deepEqual(errors, [])
    console.log('desk104: 审片台、纯标记交接、审批、回执同步、历史只读和大字布局通过')
  } finally {
    await page
      .evaluate(() => {
        window.confirm = () => true
      })
      .catch(() => {})
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
