const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { fileURLToPath } = require('node:url')
const { execFileSync } = require('node:child_process')
const { dispatch } = require('../cli.cjs')
const { digest, ffmpeg } = require('../engine/media.cjs')
const scene = require('./fixtures/scenes.cjs')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-104-cache-ui-')))
  process.env.ACUT_HOME = home
  const movie = path.join(home, '示例.mp4'),
    project = path.join(home, '示例.acut')
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-loop',
    '1',
    '-i',
    scene(home),
    '-vf',
    'scale=640:360',
    '-t',
    '1',
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    movie,
  ])
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  run('submit_review', { movie, name: '山里喝茶', requestId: 'cache105' })
  require('../engine/catalog.cjs').opened(project, 1)
  const preview = run('preview', { frame: 0 }).path
  const playback = fileURLToPath(run('reviewStart', { force: true }).url)
  const extra = []
  for (const [i, name] of [
    '预览色彩测试 · 试剪',
    '一部片名很长的审片记录'.repeat(7),
    '看不到缩略图的片子',
    '没有缓存的片子',
  ].entries()) {
    const file = path.join(home, `sample-${i}.acut`)
    const source = path.join(home, `test-${i}.mp4`)
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      i === 0 ? 'testsrc2=s=320x180:r=25:d=1' : 'smptebars=s=180x320:r=25:d=1',
      '-c:v',
      'libx264',
      source,
    ])
    dispatch(file, { action: 'submit_review', movie: source, name, requestId: `preview-${i}` }, 'human')
    require('../engine/catalog.cjs').opened(file, 1)
    if (i === 3) continue
    const clip = dispatch(file, { action: 'preview', frame: 0 }, 'human').path
    if (i === 2) {
      fs.writeFileSync(clip, 'invalid preview')
      require('../engine/cache.cjs').touch([clip])
    }
    extra.push(clip)
  }
  const report = path.join(path.dirname(preview), '报告.html'),
    evidence = project + '.review'
  fs.mkdirSync(evidence, { recursive: true })
  const capture = path.join(evidence, '原始截图.jpg')
  fs.writeFileSync(report, '报告')
  fs.writeFileSync(capture, '证据')
  const files = [movie, project, report, capture],
    before = files.map(digest)
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home],
    env: { ...process.env, ACUT_HOME: home },
  })
  try {
    const p = await app.firstWindow(),
      errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(10000)
    await app.evaluate(({ dialog, BrowserWindow }, folder) => {
      BrowserWindow.getAllWindows()[0].setSize(1040, 690)
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      globalThis.prompts = []
      dialog.showMessageBox = async (_, options) => {
        if (!options.detail.includes('不会删除') || options.defaultId !== 0) throw Error('清理未正确确认')
        globalThis.prompts.push(options.message)
        return { response: globalThis.prompts.length > 1 ? 1 : 0 }
      }
    }, home)
    const $ = (s) => p.locator(s),
      click = (a) => $(`[data-act="${a}"]`).first().click()
    const idle = () => $('.cachePanel:not([aria-busy]) #cacheDays').waitFor()
    await click('settings')
    await click('prefPage:files')
    await idle()
    assert.deepEqual(await $('#cacheDays button').allTextContents(), ['15 天', '30 天', '从不清'])
    const selected = () => $('#cacheDays [aria-pressed=true]').innerText()
    assert.equal(await selected(), '30 天')
    assert.equal(await $('.cacheCard').count(), 4)
    const text = await $('.cachePanel').innerText()
    assert.match(text, /临时文件占用/)
    assert(!/共享播放缓存|\.acut|查看保存位置|选择目录|恢复默认位置|没有缓存的片子|\/Users\//.test(text))
    await p.waitForFunction(() => document.querySelectorAll('.cacheCover img').length === 3)
    assert.equal(
      await $('.cacheCover img').evaluateAll((images) => new Set(images.map((img) => img.src)).size),
      3,
    )
    const broken = $('.cacheCard').filter({ hasText: '看不到缩略图' })
    assert(await broken.locator('.cacheCover svg').isVisible())
    assert(await broken.locator('button').isEnabled())
    for (const [w, columns] of [
      [1040, 2],
      [1440, 3],
    ]) {
      await app.evaluate(
        ({ BrowserWindow }, width) =>
          BrowserWindow.getAllWindows()[0].setSize(width, width === 1040 ? 690 : 800),
        w,
      )
      await p.waitForFunction((width) => innerWidth === width, w)
      for (const size of ['small', 'standard', 'large']) {
        const result = await p.evaluate((size) => {
          document.documentElement.dataset.textSize = size
          const cards = [...document.querySelectorAll('.cacheCard')]
          const grid = document.querySelector('.cacheGrid')
          return [
            getComputedStyle(grid).gridTemplateColumns.split(' ').length,
            Math.max(...cards.map((c) => c.offsetHeight)) - Math.min(...cards.map((c) => c.offsetHeight)) <=
              1,
            cards.every(
              (c) =>
                c.scrollWidth <= c.clientWidth + 1 &&
                c.querySelector('button').getBoundingClientRect().right <= c.getBoundingClientRect().right,
            ),
          ]
        }, size)
        assert.deepEqual(result, [columns, true, true])
        assert(
          await $('.cacheCard button')
            .first()
            .evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight),
        )
      }
      if (process.env.ACUT_LAYOUT_SHOTS)
        await p.screenshot({ path: path.resolve(`tmp/cache105-${w}.png`), scale: 'css' })
    }
    for (const days of [0, 30, 15]) {
      await $(`[data-days="${days}"]`).click()
      await idle()
      assert.equal(await selected(), days ? days + ' 天' : '从不清')
    }
    const clear = (name) => $('.cacheCard').filter({ hasText: name }).locator('button').click()
    const total = await $('.cacheSummary strong').innerText()
    await clear('山里喝茶')
    await idle()
    assert(fs.existsSync(preview))
    await clear('山里喝茶')
    await idle()
    assert(!fs.existsSync(preview))
    assert(fs.existsSync(playback))
    assert.deepEqual(
      await app.evaluate(() => globalThis.prompts),
      Array(2).fill('清理《山里喝茶》的预览缓存？'),
    )
    assert.notEqual(await $('.cacheSummary strong').innerText(), total)
    assert.match(await $('#cacheStatus').innerText(), /已释放/)
    assert(extra.every((f) => fs.existsSync(f)))
    for (const name of ['看不到缩略图', '预览色彩测试', '一部片名']) {
      await clear(name)
      await idle()
    }
    assert(fs.existsSync(playback))
    assert.equal(await $('.cacheEmpty').innerText(), '暂时没有可以清理的预览')
    assert.notEqual(await $('.cacheSummary strong').innerText(), '0 B')
    assert.equal(await $('[data-cache=clear]').count(), 0)
    await $('.cacheAdvanced summary').click()
    await $('[data-cache=choose]').click()
    await idle()
    assert.equal(await $('.cachePanel code').first().textContent(), path.join(home, 'Acut-Playback'))
    await p.reload()
    await click('settings')
    await idle()
    assert.equal(await selected(), '15 天')
    await $('.cacheAdvanced summary').click()
    await $('[data-cache=reset]').click()
    await idle()
    assert.deepEqual(files.map(digest), before)
    assert.deepEqual(errors, [])
    console.log('cache105 desktop PASS')
  } finally {
    await app.close()
    assert(
      path.dirname(home) === fs.realpathSync(os.tmpdir()) &&
        path.basename(home).startsWith('acut-104-cache-ui-'),
    )
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
