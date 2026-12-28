const { _electron } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const catalog = require('../engine/catalog.cjs')
const { dispatch } = require('../cli.cjs')
const { ffmpeg } = require('../engine/media.cjs')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-library104-')))
  process.env.ACUT_HOME = home
  const movie = path.join(home, '样片.mp4')
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=1', movie])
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
    p.setDefaultTimeout(8000)
    const $ = (selector) => p.locator(selector)
    const button = (action) => $(`[data-act="${action}"]:visible`).first()
    const titles = () => $('.projectEntry:visible .projectTitle').allTextContents()
    const view = (name) => $(`[data-shelf-view="${name}"]`).click()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 690))
    await $('#shelfIntro').waitFor()
    assert.equal(await $('#shelfIntro li').count(), 3)
    assert.equal(await $('dialog[open]').count(), 0)
    assert(await button('movie').isEnabled())
    await $('#shelfIntro [data-dismiss-intro]').first().click()
    await p.reload()
    await $('.startEmpty').waitFor()
    assert(await $('#shelfIntro').isHidden())
    await button('prefPage:help').click()
    assert.equal(await $('#prefsBody h1').textContent(), '使用说明')
    await button('backSettings').click()
    for (const name of ['小岛 · 已通过', '半岛 · 全部批注已确认', '湖边风光 · 零批注', '短片 ABC <样例>']) {
      const file = path.join(home, name + '.acut')
      catalog.submit(file, { movie, requestId: name, name })
      if (name.startsWith('半岛')) {
        dispatch(
          file,
          { action: 'apply', base: 1, ops: [{ op: 'annotate', id: 'abc', text: '意见', frame: 1 }] },
          'human',
        )
        dispatch(
          file,
          { action: 'apply', base: 2, ops: [{ op: 'noteStatus', id: 'abc', status: 'resolved' }] },
          'human',
        )
      }
      if (name.startsWith('小岛'))
        catalog.decide(file, { ...catalog.summary(file), approved: true, seq: 0, actor: '测试' })
    }
    await button('refreshList').click()
    await $('#shelfQuery').waitFor()
    const initial = catalog.projects().map((r) => r.name)
    assert.deepEqual(await titles(), initial)
    assert.match(await $('#total').innerText(), /3 条待看 · 已通过 1/)
    assert.doesNotMatch(await $('#projects').innerText(), /记录修订|\.acut|修订 #/)
    await view('pending')
    assert.deepEqual(await titles(), initial.slice(0, 3))
    await $('#shelfQuery').fill('岛')
    assert.deepEqual(await titles(), ['半岛 · 全部批注已确认'])
    await view('approved')
    assert.deepEqual(await titles(), ['小岛 · 已通过'])
    await button('history:3').click()
    await $('.historyDecision').waitFor()
    assert.match(await $('#history-3').innerText(), /成片修改轮次/)
    assert.match(await $('.autoSaves summary').innerText(), /审片记录修订/)
    await $('.autoSaves summary').click()
    assert.match(await $('.autoSaves').innerText(), /记录编号：.*\n.*修订 #1/)
    for (const size of ['small', 'large', 'standard']) {
      await p.evaluate((s) => (document.documentElement.dataset.textSize = s), size)
      assert(
        await p.evaluate(
          () =>
            document.querySelector('#workspace').scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.shelf button')].every((b) => b.scrollWidth <= b.clientWidth + 1),
        ),
      )
    }
    await button('decide:3').click()
    await $('#shelfEmpty').waitFor()
    assert.deepEqual(
      catalog.projects().filter((r) => r.approval?.approved),
      [],
    )
    assert.match(await $('#shelfEmpty').innerText(), /没有找到匹配的片子/)
    await $('#shelfReset').click()
    assert.equal(await $('#shelfQuery').inputValue(), '')
    await view('all')
    await $('#shelfQuery').fill('ａｂｃ')
    assert.deepEqual(await titles(), ['短片 ABC <样例>'])
    await $('#shelfClear').click()
    assert.deepEqual(
      await titles(),
      catalog.projects().map((r) => r.name),
    )
    assert.deepEqual(errors, [])
    console.log('library104-desktop PASS')
  } finally {
    await app.close()
    assert(
      path.dirname(home) === fs.realpathSync(os.tmpdir()) &&
        path.basename(home).startsWith('acut-library104-'),
    )
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
