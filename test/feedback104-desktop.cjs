const { _electron } = require('playwright')
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-feedback-')))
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
    p.setDefaultTimeout(6000)
    const $ = (selector) => p.locator(selector)
    const button = (key) => $(`[data-feedback="${key}"]`)
    const open = () => $('[data-act=feedback]').click()
    const copied = () => app.evaluate(() => globalThis.mockCopy)
    await app.evaluate(({ BrowserWindow, ipcMain }) => {
      BrowserWindow.getAllWindows()[0].setSize(1040, 690)
      ipcMain.removeHandler('copy')
      ipcMain.handle('copy', (_, value) => {
        globalThis.mockCopy = value
      })
    })
    await open()
    await $('#feedbackForm').waitFor()
    assert.equal(await $('#feedbackForm button[type=submit]').count(), 0)
    await $('#feedbackForm [name=summary]').fill('这个地方不直观')
    await $('#feedbackForm [name=description]').fill('第二步希望有提示')
    await $('#feedbackForm [value=功能建议]').check()
    const image = await p.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 12
      canvas.height = 10
      return canvas.toDataURL().split(',')[1]
    })
    await $('#feedbackForm input[type=file]').setInputFiles({
      name: '私人路径.png',
      mimeType: 'image/png',
      buffer: Buffer.from(image, 'base64'),
    })
    await $('#fbImages img').waitFor()
    const paste = (n) =>
      p.evaluate(
        async ([n, base64]) => {
          const data = new DataTransfer()
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
          for (let i = 0; i < n; i++) data.items.add(new File([bytes], '私密.png', { type: 'image/png' }))
          document
            .querySelector('#feedbackForm textarea')
            .dispatchEvent(
              new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
            )
        },
        [n, image],
      )
    await paste(8)
    await $('#fbImages img').nth(8).waitFor()
    await paste(1)
    assert.match(await $('#fbStatus').innerText(), /最多/)
    assert.equal(await $('#fbImages img').count(), 9)
    await $('#fbImages img').first().click()
    await $('#zoom').waitFor()
    await p.keyboard.press('Escape')
    await $('#fbImages [aria-label^=删除]').first().click()
    await button('copy').click()
    await p.waitForFunction(() => document.querySelector('#fbStatus').textContent.includes('已复制'))
    assert.match(await copied(), /功能建议.*不直观/)
    assert.doesNotMatch(await copied(), /Users|私密|私人路径|base64/)
    await button('contact').click()
    await $('.contactCard').waitFor()
    for (const theme of ['dark', 'light']) {
      await p.evaluate((theme) => {
        document.documentElement.dataset.appearance = theme
        document.documentElement.style.fontSize = '16px'
      }, theme)
      assert.equal(
        await $('.contactCard img').evaluate((img) => getComputedStyle(img).backgroundColor),
        'rgb(255, 255, 255)',
      )
      assert(await $('.contactGrid').evaluate((el) => el.scrollWidth <= el.clientWidth))
      await $('.contactCard').click()
      await $('#zoom.contactZoom').waitFor()
      await p.keyboard.press('Escape')
    }
    await button('email0').click()
    assert.equal(await copied(), 'feifan8@agent.qq.com')
    await button('email1').click()
    assert.equal(await copied(), 'feifan4589@163.com')
    await button('system').click()
    assert.match(await copied(), /^Acut [\d.]+ · macOS [\d.]+$/)
    await $('[data-act=backSettings]').click()
    await open()
    await $('#feedbackForm').waitFor()
    assert.equal(await $('#fbImages img').count(), 8)
    await p.keyboard.press('Escape')
    // Exercise the configured UI with an in-process stub, never a live endpoint.
    await app.evaluate(({ ipcMain, app }) => {
      ipcMain.removeHandler('feedback')
      ipcMain.handle('feedback', (_, action, options) => {
        if (action === 'info') return { enabled: true, version: app.getVersion(), macOS: '15.0' }
        if (!globalThis.previous) {
          globalThis.previous = options.requestId
          throw Error('offline')
        }
        if (globalThis.previous !== options.requestId) throw Error('changed')
        return { id: 'FB-104' }
      })
    })
    await open()
    await $('#feedbackForm [type=submit]').click()
    await p.getByText('重试提交', { exact: true }).waitFor()
    assert.equal(await $('#feedbackForm [name=summary]').inputValue(), '这个地方不直观')
    assert.equal(await $('#fbImages img').count(), 8)
    await $('#feedbackForm [type=submit]').click()
    await p.getByText(/反馈编号：FB-104/).waitFor()
    assert.deepEqual(errors, [])
    console.log('feedback104 desktop PASS')
  } finally {
    await app.close()
    assert(
      path.dirname(home) === fs.realpathSync(os.tmpdir()) && path.basename(home).startsWith('acut-feedback-'),
    )
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
