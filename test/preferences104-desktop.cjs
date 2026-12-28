const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-prefs104-')))
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home],
    env: { ...process.env, ACUT_HOME: home },
    timeout: 22000,
  })
  try {
    const p = await app.firstWindow(),
      errors = []
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => errors.push(e.message))
    const $ = (s) => p.locator(s)
    const action = (a) =>
      $('[data-act="' + a + '"]:visible')
        .first()
        .click()
    const nav = (page) => $('#categories [data-act="prefPage:' + page + '"]').click()
    await app.evaluate(({ BrowserWindow, ipcMain }) => {
      BrowserWindow.getAllWindows()[0].setSize(1040, 690)
      // Test the payload, never overwrite the user's clipboard.
      ipcMain.removeHandler('copy')
      ipcMain.handle('copy', (_, text) => {
        globalThis.acutCopied = text
      })
    })
    await action('settings')
    assert.equal(await $('#prefsBody h1').innerText(), '外观')
    assert.equal(await $('[data-act="prefPage:general"]').count(), 0)
    for (const term of ['通用', '启动页']) {
      await $('#prefSearch').fill(term)
      assert.equal(await $('#prefsBody .line').count(), 0)
    }
    await action('backSettings')
    await p.evaluate(() => localStorage.setItem('acut.settingsPage', 'general'))
    await action('settings')
    assert.equal(await $('#prefsBody h1').innerText(), '外观')
    await nav('keys')
    await action('backSettings')
    await action('settings')
    assert.equal(await $('#prefsBody h1').innerText(), '快捷键')
    await action('backSettings')
    await action('account')
    assert.equal(await $('#prefsBody h1').innerText(), '本机资料')
    assert.match(await $('#pref-profile').innerText(), /不是登录账号/)
    await $('#prefSearch').fill('登录')
    assert.equal(await $('#prefsBody .line').count(), 0)
    await $('#prefSearch').fill('本机资料')
    await action('prefJump:profile')
    await $('#pref-profile.highlight').waitFor()
    await $('#prefSearch').fill('文字大小')
    await action('prefJump:textSize')
    await $('#pref-textSize.highlight').waitFor()
    assert.equal(await $('[name=acut-size]:checked').inputValue(), 'standard')
    for (const [size, px] of [
      ['standard', 14],
      ['small', 12],
      ['large', 16],
    ]) {
      await $(`[name=acut-size][value=${size}]`).check()
      assert.equal(await $('body').evaluate((el) => getComputedStyle(el).fontSize), px + 'px')
      assert.equal(await $('#prefSearch').evaluate((el) => getComputedStyle(el).fontSize), px + 'px')
      assert(
        await $('#categories h3')
          .first()
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 10),
      )
      assert(await $('#categories').evaluate((el) => el.scrollWidth <= el.clientWidth))
    }
    await action('backSettings')
    await p.reload()
    await action('settings')
    assert.equal(await $('[name=acut-size]:checked').inputValue(), 'large')
    await nav('connect')
    await $('#pref-connection .ok').waitFor()
    assert(!(await $('#advancedConnection').evaluate((el) => el.open)))
    assert.match(await $('#prefsBody').innerText(), /不必安装专用剪辑技能/)
    assert.doesNotMatch(await $('#prefsBody').innerText(), /ELECTRON_RUN_AS_NODE|mcpServers|\d+ 项/)
    await action('copyConfig:instructions')
    await $('#connectionCopy').waitFor()
    const payload = await app.evaluate(() => globalThis.acutCopied)
    for (const key of [
      'acut_submit_review',
      'project',
      'movie',
      'requestId',
      'base',
      'replies',
      'SRT/VTT',
      '不自动打开窗口',
      'mcpServers',
    ])
      assert(payload.includes(key), key)
    await $('#prefSearch').fill('MCP')
    await action('prefJump:mcp')
    await $('#pref-mcp.highlight').waitFor()
    assert(await $('#advancedConnection').evaluate((el) => el.open))
    await action('copyConfig:mcp')
    await $('#connectionCopy').waitFor()
    assert.equal(await app.evaluate(() => globalThis.acutCopied), await $('#mcp').textContent())
    await nav('about')
    assert((await $('#pref-version').innerText()).includes('Acut ' + require('../package.json').version))
    assert.equal(await $('.release:visible b').first().innerText(), 'v' + require('../package.json').version)
    assert(!(await $('.release').last().isVisible()))
    await $('.pastUpdates summary').click()
    assert.equal(await $('.release:visible').count(), require('../desktop/releases.js').length)
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await $('#prefsBody [data-act="prefPage:help"]').click()
    assert.equal(await $('#guideSteps figure:visible').count(), 4)
    assert(await $('#guideMovie').evaluate((el) => el.paused && !el.hasAttribute('src')))
    const intro = await $('#pref-guide > p').allTextContents()
    assert.equal(intro.length, 4)
    assert.match(intro[0], /需要我们一条条指出、反复修改。.*对话框里用文字说/)
    assert(!intro.join('').includes('看不见'))
    assert.match(intro[3], /字幕校对/)
    const mediaReady = executablePath || fs.existsSync(path.resolve(__dirname, '../desktop/demo/guide.mp4'))
    if (mediaReady) {
      await p.waitForFunction(() =>
        [...document.querySelectorAll('#guideSteps img')].every((im) => im.naturalWidth > 0),
      )
      await p.emulateMedia({ reducedMotion: 'no-preference' })
      await nav('look')
      await nav('help')
      await p.evaluate(() => window.dispatchEvent(new Event('focus')))
      await p.waitForFunction(() => document.querySelector('#guideMovie').currentTime > 0.2)
      const movie = await $('#guideMovie').elementHandle()
      assert(await movie.evaluate((v) => v.loop && v.muted && v.duration >= 15 && v.duration <= 25))
      await $('#guideToggle').click()
      assert(await movie.evaluate((v) => v.paused))
      await $('#guideToggle').click()
      await p.waitForFunction(() => !document.querySelector('#guideMovie').paused)
      await movie.evaluate((v) => {
        v.currentTime = 7
      })
      await $('#guideRestart').click()
      assert(await movie.evaluate((v) => v.currentTime < 2))
      await p.evaluate(() => window.dispatchEvent(new Event('blur')))
      assert(await movie.evaluate((v) => v.paused))
      await p.evaluate(() => window.dispatchEvent(new Event('focus')))
      await p.waitForFunction(() => !document.querySelector('#guideMovie').paused)
      await $('#guideSwitch').click()
      assert(await movie.evaluate((v) => v.paused))
      assert.equal(await $('#guideSteps figure:visible').count(), 4)
      await $('#guideSwitch').click()
      await p.waitForFunction(() => !document.querySelector('#guideMovie').paused)
      await movie.evaluate((v) => {
        v.currentTime = 5
      })
      await p.waitForFunction(() => !document.querySelector('#guideMovie').seeking)
      await nav('look')
      assert(await movie.evaluate((v) => v.paused))
      await nav('help')
      await p.evaluate(() => window.dispatchEvent(new Event('focus')))
      await p.waitForFunction(() => {
        const v = document.querySelector('#guideMovie')
        return !v.paused && v.currentTime >= 5 && v.currentTime < 7
      })
      await $('#guideMovie').evaluate((v) => v.dispatchEvent(new Event('error')))
      assert.equal(await $('#guideSteps figure:visible').count(), 4)
    }
    assert.equal(await $('#pref-guide [data-act="prefPage:contact"]').count(), 1)
    await action('backSettings')
    assert.deepEqual(errors, [])
    console.log(
      'preferences104-desktop PASS',
      mediaReady ? '实机演示和静态回退' : '仅静态结构，未生成演示文件',
    )
  } finally {
    await app.close()
    assert(
      path.dirname(home) === fs.realpathSync(os.tmpdir()) && path.basename(home).startsWith('acut-prefs104-'),
    )
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
