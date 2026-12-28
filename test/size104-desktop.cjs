const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { execFileSync } = require('node:child_process')
const { ffmpeg } = require('../engine/media.cjs')
const catalog = require('../engine/catalog.cjs')
const { dispatch } = require('../cli.cjs')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-size-')))
  process.env.ACUT_HOME = home
  const project = path.join(home, '批准状态与长片名测试.acut'),
    movie = path.join(home, '片子.mp4')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=0x24443e:s=360x640:r=25:d=2',
    '-c:v',
    'libx264',
    movie,
  ])
  const name = '长片名与大字模式下的审片记录'.repeat(4)
  const { rev } = catalog.submit(project, {
    requestId: 'size',
    movie,
    name,
    subtitles: [{ at: 0, end: 40, text: '这是字幕校对示例。' }],
  })
  dispatch(
    project,
    {
      action: 'apply',
      base: rev,
      ops: Array.from({ length: 12 }, (_, i) => ({
        op: 'annotate',
        id: 'sample' + i,
        frame: i,
        text: '请把画面上的字放大一些',
        shapes: [],
      })),
    },
    'human',
  )
  catalog.decide(project, {
    ...catalog.summary(project),
    approved: true,
    confirmed: 12,
    actor: '测试作者',
    seq: 0,
  })
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home, project],
    env: { ...process.env, ACUT_HOME: home },
  })
  const p = await app.firstWindow(),
    errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(9000)
  try {
    await p.waitForFunction(
      () =>
        typeof prepared !== 'undefined' && prepared && !preview.opening && document.querySelector('#frame'),
    )
    await p.evaluate(() => {
      localStorage.setItem('acut.personal.v2', JSON.stringify({ name: '很长的作者显示名称测试' }))
    })
    await p.reload()
    await p.waitForFunction(() => prepared && !preview.opening && document.querySelector('#frame'))
    await p.locator('#deskApproval').waitFor()
    assert.match(await p.locator('#deskApproval').innerText(), /另有 12 条未处理/)
    const failed = []
    for (const [width, height] of [
      [1040, 690],
      [1162, 760],
      [1232, 801],
      [1440, 900],
    ]) {
      await app.evaluate(
        ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size),
        [width, height],
      )
      await p.waitForFunction((w) => innerWidth === w, width)
      let frameSize
      for (const [mode, base] of [
        ['standard', 14],
        ['small', 12],
        ['large', 16],
      ]) {
        const info = await p.evaluate(async (mode) => {
          document.documentElement.dataset.textSize = mode
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          const bad = []
          const boxes = [
            '#head',
            '#main',
            '#toolbar',
            '.control',
            '.topline',
            '#editor',
            '.sidehead',
            '.filters',
            '#list',
            '#side',
          ]
          for (const sel of boxes) {
            const e = document.querySelector(sel)
            if (e && e.scrollWidth > e.clientWidth + 1) bad.push([sel, e.scrollWidth - e.clientWidth])
          }
          for (const sel of [
            '#head button',
            '.control button',
            '#toolbar button',
            '#side .sidehead button',
            '.topline button',
          ]) {
            const btns = [...document.querySelectorAll(sel)].filter((e) => e.offsetWidth)
            for (const [i, b] of btns.entries()) {
              const r = b.getBoundingClientRect()
              if (r.right > innerWidth + 1 || r.left < 0 || r.bottom > innerHeight + 1)
                bad.push(['offscreen', b.dataset.act])
              for (const other of btns.slice(i + 1)) {
                const s = other.getBoundingClientRect()
                if (
                  Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 &&
                  Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1
                )
                  bad.push(['overlap', b.dataset.act, other.dataset.act])
              }
            }
          }
          const sizes = [...document.querySelectorAll('body,button,small,textarea,.time,.ruler,.tag')]
            .filter((e) => e.offsetWidth)
            .map((e) => parseFloat(getComputedStyle(e).fontSize))
          const r = document.querySelector('#frame').getBoundingClientRect()
          return {
            bad,
            smallest: Math.min(...sizes),
            base: parseFloat(getComputedStyle(document.body).fontSize),
            frame: [r.width, r.height].map(Math.round),
          }
        }, mode)
        if (process.env.ACUT_LAYOUT_SHOTS && mode === 'large')
          await p.screenshot({ path: path.join(home, width + '.png'), scale: 'css' })
        frameSize ??= info.frame
        if (
          info.bad.length ||
          info.base !== base ||
          info.smallest < 10 ||
          info.frame.some((n, i) => Math.abs(n - frameSize[i]) > 1)
        )
          failed.push({ width, mode, frameSize, ...info })
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(failed, [])
    console.log('size104 PASS: 4 个窗口尺寸 × 3 种文字大小；画面尺寸不变')
  } catch (e) {
    console.error(errors, await p.locator('body').innerText())
    throw e
  } finally {
    await app.close()
    if (process.env.ACUT_LAYOUT_SHOTS) console.log(home)
    else if (
      path.dirname(home) === fs.realpathSync(os.tmpdir()) &&
      path.basename(home).startsWith('acut-size-')
    )
      fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
