const { _electron } = require('playwright'),
  fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert/strict')
const { execFileSync } = require('child_process'),
  { dispatch } = require('../cli.cjs'),
  { digest, ffmpeg } = require('../engine/media.cjs')
const scene = require('./fixtures/scenes.cjs')
async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-addendum-')))
  console.log(home)
  process.env.ACUT_HOME = home
  const project = path.join(home, '小川 · 新书分享.acut'),
    movie = path.join(home, '母版.mp4'),
    executablePath = process.argv[2]
  const args = [...(executablePath ? [] : ['.']), '--user-data-dir=' + home]
  const env = { ...process.env, ACUT_HOME: home }
  const image = scene(home)
  const clip = (file, rate, d) =>
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-loop',
      '1',
      '-i',
      image,
      '-vf',
      'scale=1280:720,eq=brightness=-0.1',
      '-t',
      String(d),
      '-r',
      rate,
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      file,
    ])
  clip(movie, '30', 6)
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  const app = await _electron.launch({ args, env, executablePath, timeout: 24000 })
  const p = await app.firstWindow(),
    errors = []
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  const $ = (s) => p.locator(s),
    b = (a) => $('[data-act="' + a + '"]:visible').first(),
    click = (a) => b(a).click(),
    shot = (k) => p.screenshot({ path: path.join(home, k + '.png'), scale: 'css' }),
    ready = () =>
      p.waitForFunction(
        () => document.querySelector('#frame') && !preview.opening && prepared && !video.seeking && !saving,
      )
  const drag = async (a, c) => {
    const r = await $('#frame').boundingBox(),
      xy = ([x, y]) => [r.x + x * r.width, r.y + y * r.height]
    await p.mouse.move(...xy(a))
    await p.mouse.down()
    await p.mouse.move(...xy(c), { steps: 5 })
    await p.mouse.up()
  }
  try {
    await $('.startEmpty').waitFor()
    const first = run('submit_review', { movie, requestId: 'first' })
    assert(first.message.includes('已交审 1 条'))
    await $('.fresh').waitFor()
    assert.equal(app.windows().length, 1)
    assert(!(await $('#frame').count()))
    assert.equal(await $('.filepath').getAttribute('title'), project)
    assert(!(await $('#projects').innerText()).includes('母版.mp4'))
    await shot('received')
    await click('enter:0')
    await ready()
    assert(await p.evaluate(() => prepared.direct && !wait.open))
    assert.equal(await $('#head .actionHistory').count(), 0)
    assert.equal(await $('#toolbar .actionHistory button').count(), 2)
    await click('zoomOut')
    assert.equal(await $('#ratio').textContent(), '75%')
    await click('zoomOut')
    assert.equal(await $('#ratio').textContent(), '50%')
    await click('fit')
    await click('add')
    await ready()
    for (let i = 0; i < 6; i++) await click('zoomIn')
    assert.equal(await $('#ratio').textContent(), '400%')
    await click('tool:rect')
    await drag([0.44, 0.44], [0.54, 0.53])
    await click('tool:arrow')
    await drag([0.49, 0.54], [0.55, 0.59])
    await click('tool:move')
    await drag([0.55, 0.59], [0.56, 0.6])
    const points = await p.evaluate(() => draft.shapes.map((s) => s.p))
    assert(Math.abs(points[0][0][0] - 0.44) < 0.005 && Math.abs(points[1][1][1] - 0.6) < 0.005)
    const ev = await p.evaluate(() => evidence(draft))
    const old = await $('#frame').boundingBox()
    await drag([0.42, 0.55], [0.45, 0.55])
    assert((await $('#frame').boundingBox()).x > old.x + 10)
    await click('next')
    await ready()
    assert.equal(await $('#ratio').textContent(), '400%')
    await click('prev')
    await ready()
    await shot('zoom')
    await click('fit')
    assert.deepEqual(await p.evaluate(() => evidence(draft)), ev)
    await $('#memo').fill('例句里保留小川，不修改批注。')
    await click('save')
    await ready()
    assert.equal(run('annotations').annotations[0].shapes.length, 2)
    const before = digest(project)
    await click('tab:proof')
    assert.equal(await $('.captionInput').count(), 0)
    assert.equal(await $('#captionCount').textContent(), '暂无本片字幕')
    await click('captionImport')
    await $('#captionPaste').fill(Array.from({ length: 15 }, (_, i) => '我是小川。' + i).join('\n'))
    await click('captionLoad')
    await p.evaluate(() => (window.confirm = () => true))
    assert.equal(await $('.captionInput').count(), 15)
    const line = (i) => $('.captionInput').nth(i)
    await line(0).fill('我是小川。')
    assert.equal(await $('#captionText').textContent(), '我是小川。')
    await line(0).evaluate((e) => e.setSelectionRange(2, 2))
    await p.keyboard.press('Enter')
    assert.equal(await $('.captionInput').count(), 16)
    assert.equal(await line(1).inputValue(), '小川。')
    assert.equal(await p.evaluate(() => document.activeElement.selectionStart), 0)
    await p.keyboard.press('Backspace')
    assert.equal(await line(0).inputValue(), '我是小川。')
    assert.equal(await p.evaluate(() => document.activeElement.selectionStart), 2)
    await line(0).evaluate((e) => e.setSelectionRange(0, 0))
    await p.keyboard.press('Backspace')
    assert.equal(await $('.captionInput').count(), 15)
    await line(0).evaluate((e) => e.setSelectionRange(0, 2))
    await p.keyboard.press('Backspace')
    assert.equal(await line(0).inputValue(), '小川。')
    await click('captionReset')
    await line(0).focus()
    await line(0).evaluate((e) => {
      const i = e.value.indexOf('小川')
      e.setSelectionRange(i, i + 2)
    })
    await p.waitForFunction(() => document.querySelector('#captionFind').value === '小川')
    assert.equal(await $('#captionMatches').textContent(), '全篇 15 处')
    assert(!(await b('captionReplace').isDisabled()))
    await $('#captionNew').fill('小川')
    assert(await b('captionReplace').isDisabled())
    await $('#captionNew').fill('大壮')
    await shot('proof')
    await click('captionReplace')
    assert.equal(
      await p.evaluate(
        () =>
          [...document.querySelectorAll('.captionInput')]
            .map((e) => e.value)
            .join(' ')
            .split('大壮').length - 1,
      ),
      15,
    )
    await $('#captionFind').fill('不存在的词')
    assert(await b('captionReplace').isDisabled())
    assert.equal(await $('[data-act=captionImport]').count(), 0)
    await $('#captionFind').fill('。')
    await $('#captionNew').fill('')
    await click('captionReplace')
    assert.equal(await line(0).inputValue(), '我是大壮0')
    await $('#captionFind').fill('大壮')
    await $('#captionNew').fill('  ')
    await click('captionReplace')
    assert.equal(await line(0).inputValue(), '我是  0')
    assert.equal(digest(project), before)
    await click('tab:desk')
    await ready()
    assert.equal(await $('#memo').inputValue(), '例句里保留小川，不修改批注。')
    await click('settings')
    await click('prefPage:look')
    await $('input[value=light]').check()
    await click('backSettings')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 690))
    await p.waitForTimeout(250)
    const geometry = await p.evaluate(() =>
      ['#head', '.control', '#toolbar', '.topline'].map((k) => {
        const el = document.querySelector(k)
        return [el.offsetWidth, el.scrollWidth]
      }),
    )
    console.log('geometry', geometry)
    assert(geometry.every(([w, s]) => s <= w + 1))
    await shot('desk')
    await click('tab:proof')
    assert.equal(await $('.captionInput').count(), 15)
    await shot('proofLight')
    await click('menu')
    await click('home')
    await b('enter:0').waitFor()
    assert.equal(await $('.fresh').count(), 0)
    await click('history:0')
    await $('.roundRow').first().waitFor()
    assert.equal(await $('.roundRow').count(), 1)
    assert.equal(await $('.autoSaves button:visible').count(), 0)
    await shot('rounds')
    await $('.autoSaves summary').click()
    const copy = path.join(home, '恢复副本.acut')
    await app.evaluate(({ dialog }, dest) => {
      dialog.showSaveDialog = async () => ({ filePath: dest })
    }, copy)
    await click('recover:0-2')
    await p.waitForFunction(() => document.querySelectorAll('.projectEntry').length === 2)
    assert.equal(digest(project), before)
    assert.equal(dispatch(copy, { action: 'annotations' }).annotations[0].evidence, 'saved')
    const m2 = path.join(home, '换版.mp4')
    clip(m2, '24000/1001', 16)
    const sub = run('submit_review', { movie: m2, requestId: 'second', base: 2 })
    assert.equal(sub.round, 2)
    await click('refreshList')
    await $('.fresh').waitFor()
    await click('enter:0')
    await ready()
    const beforeSwap = await p.evaluate(() => [frame, sel, prepared.partial])
    await p.waitForFunction(() => !prepared.partial && !!prepared.strip && !video.seeking)
    assert.deepEqual(await p.evaluate(() => [frame, sel]), beforeSwap.slice(0, 2))
    console.log('handoff', beforeSwap[2])
    await click('menu')
    await click('home')
    await b('enter:0').waitFor()
    await click('history:0')
    await p.waitForFunction(() => document.querySelectorAll('.roundRow').length === 2)
    await shot('versions')
    assert.deepEqual(errors, [])
    console.log('append-desktop PASS')
  } catch (e) {
    console.log(e)
    await shot('error')
    console.log((await $('body').innerText()).slice(-550))
    await p.evaluate(() => (dirty = false))
    throw e
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
