const { _electron } = require('playwright'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  os = require('os'),
  { execFileSync } = require('child_process')
const { dispatch } = require('../cli.cjs'),
  { ffmpeg, digest } = require('../engine/media.cjs')
async function test() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acut-review-test-')),
    mp = path.join(home, '测试 v1.mp4'),
    second = path.join(home, '测试 v2.mp4'),
    report = path.join(home, '审片报告.html')
  process.env.ACUT_HOME = home
  console.log(home)
  for (const [i, m] of [mp, second].entries())
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=' + (i ? '360x640' : '960x540') + ':r=' + (i ? 30 : 25) + ':d=4',
      '-f',
      'lavfi',
      '-i',
      'sine=d=4',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      m,
    ])
  let dest
  const init = digest(mp),
    executablePath = process.argv[2],
    app = await _electron.launch({
      args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home],
      executablePath,
      timeout: 25000,
    })
  const page = await app.firstWindow(),
    errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(-300))
  })
  const $ = (s) => page.locator(s),
    click = (a) =>
      $('[data-act="' + a + '"]:visible')
        .first()
        .click(),
    shot = (n) => page.screenshot({ path: path.join(home, n + '.png') }),
    ready = () =>
      page.waitForFunction(
        () =>
          document.querySelector('#frame') &&
          document.querySelector('#wait') &&
          !document.querySelector('#wait').open &&
          !preview.opening &&
          !!prepared &&
          !video.seeking,
      )
  const get = () => dispatch(dest, { action: 'annotations' })
  try {
    await app.evaluate(
      ({ dialog, shell }, [mp, second, dest, report]) => {
        const src = [mp, second],
          out = [report]
        dialog.showOpenDialog = async () => ({ filePaths: [src.shift()] })
        dialog.showSaveDialog = async () => ({ filePath: out.shift() })
        shell.showItemInFolder = () => {}
      },
      [mp, second, dest, report],
    )
    await $('[data-act=movie]').waitFor()
    await shot('welcome')
    await click('movie')
    await ready()
    dest = await page.evaluate(() => file)
    assert.equal(path.basename(path.dirname(dest)), 'Reviews')
    assert(fs.existsSync(dest))
    await click('play')
    await page.waitForTimeout(900)
    await click('play')
    await ready()
    let f = await page.evaluate(() => frame)
    assert(f > 0)
    await click('next')
    await ready()
    assert.equal(await page.evaluate(() => frame), f + 1)
    await click('add')
    await ready()
    const drag = async (a, c) => {
      const r = await $('#frame').boundingBox()
      await page.mouse.move(r.x + r.width * a[0], r.y + r.height * a[1])
      await page.mouse.down()
      await page.mouse.move(r.x + r.width * c[0], r.y + r.height * c[1], { steps: 8 })
      await page.mouse.up()
    }
    await click('tool:rect')
    await drag([0.32, 0.3], [0.65, 0.57])
    await click('tool:arrow')
    await drag([0.5, 0.55], [0.5, 0.7])
    await click('tool:pen')
    await drag([0.1, 0.1], [0.25, 0.2])
    await click('undo')
    await $('#scope').selectOption('range')
    await $('#memo').fill('方框里的内容向下移动到箭头尖端。<script>')
    await click('save')
    await $('.note.active').waitFor()
    await ready()
    await shot('desk')
    const n = get().annotations[0]
    assert(n.endFrame > n.frame)
    assert(n.images)
    assert.equal(n.shapes.length, 2)
    assert.notEqual(digest(n.images.original), digest(n.images.marked))
    await page.reload()
    await ready()
    await click('tab:agent')
    await page.waitForFunction(() => document.querySelector('figure img')?.naturalWidth > 0)
    await shot('agent')
    await click('send')
    await $('#prompt').waitFor({ state: 'attached' })
    assert(await $('#prompt').isHidden())
    await click('submitted')
    await page.waitForFunction(() => !document.querySelector('#modal').open)
    assert.equal(get().annotations[0].status, 'sent')
    await click('report')
    await click('download')
    await page.waitForFunction(() => document.querySelector('#mtitle').textContent.includes('已保存'))
    assert(fs.readFileSync(report, 'utf8').includes('&lt;script&gt;'))
    await click('close')
    await click('tab:desk')
    await click('replace')
    await page.waitForFunction(() => snap?.state?.cutNumber === 2 && !wait.open)
    await ready()
    assert.equal(get().annotations[0].originFrame, n.frame)
    assert.equal(get().annotations[0].images.original, n.images.original)
    assert.equal(await $('[data-act="tab:compare"]').count(), 0)
    await click('contrast')
    await $('#split').waitFor()
    await shot('compare')
    await click('close')
    assert.equal(await $('[data-act=align]').count(), 0)
    assert.equal(await $('[data-act=accept]').count(), 1)
    assert((await $('#editor').innerText()).includes('确认解决'))
    await click('reject')
    await $('#reason').fill('保留原位置')
    await click('confirmBack')
    await page.waitForFunction(() => !document.querySelector('#modal').open)
    let r = get()
    assert.equal(r.annotations[0].status, 'back')
    const cli = executablePath
      ? path.resolve(executablePath, '../../Resources/app/cli.cjs')
      : path.resolve('cli.cjs')
    const action = {
      base: r.rev,
      note: '外部复核',
      ops: [{ op: 'respond', id: n.id, frame: 11, response: '已定位到第 11 帧' }],
    }
    execFileSync(executablePath || process.execPath, [cli, dest, 'apply', JSON.stringify(action)], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    })
    await click('reload')
    await page.waitForFunction(() => !preview.opening && current?.status === 'review')
    await click('contrast')
    await $('#split').waitFor()
    await click('close')
    await click('accept')
    await page.waitForFunction(() => !current && !committing && !document.querySelector('.pin'))
    assert.equal(get().annotations[0].status, 'resolved')
    assert.equal(digest(mp), init)
    await click('settings')
    await $('#settingsPage').waitFor()
    await click('backSettings')
    assert.equal(await $('.note:has(.sok)').count(), 1)
    await click('pick:' + n.id)
    await click('contrast')
    await $('#split').waitFor()
    await click('close')
    await click('filter:all')
    await click('tab:desk')
    await ready()
    const snapshots = Object.fromEntries(
      Object.entries(n.images).map(([key, f]) => [
        key,
        'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'),
      ]),
    )
    dispatch(
      dest,
      {
        action: 'apply',
        base: get().rev,
        ops: Array.from({ length: 79 }, (_, i) => ({
          op: 'annotate',
          id: 'extra' + i,
          frame: i,
          shapes: n.shapes,
          images: snapshots,
          text: '大批量报告测试 ' + i,
        })),
      },
      'human',
    )
    await click('reload')
    await page.waitForFunction(() => notes.length === 80 && !preview.opening && !wait.open)
    await click('report')
    assert.equal(await page.locator('.reportRow').count(), 80)
    const big = path.join(home, '80.html')
    await app.evaluate(({ dialog }, output) => {
      dialog.showSaveDialog = async () => ({ filePath: output })
    }, big)
    await click('download')
    await page.waitForFunction(() => document.querySelector('#mtitle').textContent.includes('已保存'), null, {
      timeout: 30000,
    })
    const html = fs.readFileSync(big, 'utf8')
    assert.equal(html.split('<article>').length - 1, 80)
    assert.equal(html.split('data:image/jpeg;base64,').length - 1, 160)
    console.log('80 row HTML PASS', html.length)
    assert.deepEqual(errors, [])
    console.log('review-desktop PASS')
  } catch (e) {
    await shot('error')
    console.error((await $('body').innerText()).slice(-700))
    throw e
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
