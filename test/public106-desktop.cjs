const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { version } = require('../package.json')
const date = require('../desktop/releases.js').find(([v]) => v === version)[1]
const securityEmail = require('../desktop/contact.cjs').emails[0]

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-public106-')))
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home],
    env: { ...process.env, ACUT_HOME: home, ACUT_PUBLIC: '0' },
  })
  try {
    const p = await app.firstWindow(),
      errors = [],
      requests = []
    p.setDefaultTimeout(20000)
    p.on('pageerror', (error) => errors.push(error.message))
    p.on('request', (request) => requests.push(request.url()))
    // Electron may service file: media without a Playwright network request.
    await p.evaluate(() => {
      window.overviewLoads = []
      document.addEventListener(
        'loadstart',
        (event) => {
          if (event.target.id === 'overviewMovie') window.overviewLoads.push(event.target.currentSrc)
        },
        true,
      )
    })
    const $ = (s) => p.locator(s)
    const act = (name) => $(`[data-act="${name}"]:visible`).first().click()
    const nav = (name) => $(`#categories [data-act="prefPage:${name}"]`).click()
    const link = (name) => $(`[data-public-link="${name}"]:visible`)
    const calls = () => app.evaluate(() => globalThis.linkCalls)
    const focus = (type) => p.evaluate((type) => window.dispatchEvent(new Event(type)), type)
    const playing = (id) =>
      p.waitForFunction((id) => {
        const movie = document.getElementById(id)
        return !movie.paused && movie.currentTime > 0 && !movie.seeking
      }, id)
    await app.evaluate(({ BrowserWindow, ipcMain }) => {
      BrowserWindow.getAllWindows()[0].setSize(1040, 690)
      // Intercept every link before exercising the UI. No browser, clipboard or live feedback service.
      globalThis.linkCalls = []
      ipcMain.removeHandler('openLink')
      ipcMain.handle('openLink', (_, ...args) => {
        globalThis.linkCalls.push(args)
        if (globalThis.linkError) throw Error('unavailable')
      })
      ipcMain.removeHandler('publicLinks')
      ipcMain.handle('publicLinks', () => ({ published: !!globalThis.published }))
    })
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await act('settings')
    await nav('help')
    await focus('focus')
    await playing('guideMovie')
    const guide = await $('#guideMovie').elementHandle(),
      overview = await $('#overviewMovie').elementHandle()
    assert(
      await overview.evaluate(
        (v) => v.hidden && !v.hasAttribute('src') && !v.currentSrc && v.networkState === v.NETWORK_EMPTY,
      ),
    )
    assert(!requests.some((url) => url.endsWith('/overview.mp4')))
    assert.deepEqual(await p.evaluate(() => window.overviewLoads), [])
    assert.equal(await $('#overviewToggle').innerText(), '看完整流程（30秒）')
    await $('#overviewToggle').click()
    await playing('overviewMovie')
    assert(await guide.evaluate((v) => v.paused))
    assert(
      await overview.evaluate((v) => v.muted && !v.loop && !v.autoplay && Math.abs(v.duration - 30) < 0.1),
    )
    assert.match(await overview.evaluate((v) => v.currentSrc), /^file:.*\/overview\.mp4$/)
    assert.equal(await p.evaluate(() => window.overviewLoads.length), 1)
    await $('#overviewToggle').click()
    assert(await overview.evaluate((v) => v.paused))
    await $('#overviewToggle').click()
    await playing('overviewMovie')
    await focus('blur')
    assert(await overview.evaluate((v) => v.paused))
    await focus('focus')
    assert(await guide.evaluate((v) => v.paused))
    await $('#overviewToggle').click()
    await playing('overviewMovie')
    await $('#guideToggle').click()
    await playing('guideMovie')
    assert(await overview.evaluate((v) => v.paused))
    await $('#overviewToggle').click()
    await overview.evaluate((v) => {
      v.currentTime = v.duration - 0.25
    })
    await p.waitForFunction(() => document.querySelector('#overviewMovie').ended)
    assert(await overview.evaluate((v) => v.paused && !v.hidden && v.currentTime === v.duration))
    await $('#overviewRestart').click()
    await playing('overviewMovie')
    assert(await overview.evaluate((v) => v.currentTime < 2))
    await nav('about')
    assert(await overview.evaluate((v) => v.paused))
    await link('home').waitFor()
    assert((await $('#pref-version').innerText()).includes(date))
    assert.match(await $('#pref-project').innerText(), /MIT.*feifandiv/)
    assert.equal(await $('[data-public-link]').count(), 1)
    assert.deepEqual(await calls(), [])
    await link('home').click()
    await $('#pref-project [data-act="prefPage:contact"]').click()
    await $('.contactCard').waitFor()
    assert.equal(await $('.contactEmail').count(), 2)
    assert.equal(await link('issues').count(), 0)
    assert((await $('#pref-contact').innerText()).includes('安全问题'))
    await act('backSettings')
    await act('feedback')
    await $('#feedbackForm').waitFor()
    assert.equal(await link('issues').count(), 0)
    assert((await $('#feedbackForm').innerText()).includes(securityEmail))
    await p.keyboard.press('Escape')
    await app.evaluate(() => {
      globalThis.published = true
    })
    await act('settings')
    await nav('about')
    await link('source').click()
    await link('license').click()
    await nav('contact')
    await link('issues').click()
    assert.match(await $('#pref-contact').innerText(), /真实片名、路径、头像和联系方式/)
    await act('backSettings')
    await act('feedback')
    await $('#feedbackForm [name=summary]').fill('不应发送的草稿')
    await link('issues').click()
    assert.equal(await $('#feedbackForm [name=summary]').inputValue(), '不应发送的草稿')
    assert.deepEqual(await calls(), [['home'], ['source'], ['license'], ['issues'], ['issues']])
    await app.evaluate(() => {
      globalThis.linkError = true
    })
    await link('issues').click()
    await p.getByText('未能打开浏览器，请稍后重试。').waitFor()
    await p.keyboard.press('Escape')
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await act('settings')
    await nav('help')
    await focus('focus')
    assert.equal(await $('#guideSteps figure:visible').count(), 4)
    assert(await $('#overviewMovie').evaluate((v) => !v.hasAttribute('src')))
    await $('#overviewToggle').click()
    await playing('overviewMovie')
    await $('#overviewMovie').evaluate((v) => v.dispatchEvent(new Event('error')))
    await $('#overviewPoster').waitFor()
    assert.match(await $('#overviewStatus').innerText(), /步骤图/)
    assert.equal(await $('#guideSteps figure:visible').count(), 4)
    for (const leave of [() => $('#prefSearch').fill('速览'), () => act('backSettings')]) {
      await nav('help')
      await focus('focus')
      const movie = await $('#overviewMovie').elementHandle()
      await $('#overviewToggle').click()
      await playing('overviewMovie')
      await leave()
      assert(await movie.evaluate((v) => v.paused))
    }
    assert(!requests.some((url) => /^https?:/.test(url)))
    assert.deepEqual(errors, [])
    console.log('public106 desktop PASS')
  } finally {
    await app.close()
    assert(
      path.dirname(home) === fs.realpathSync(os.tmpdir()) &&
        path.basename(home).startsWith('acut-public106-'),
    )
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
