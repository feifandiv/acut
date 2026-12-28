const { _electron } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { dispatch } = require('../cli.cjs')
const catalog = require('../engine/catalog.cjs')
const { digest, ffmpeg } = require('../engine/media.cjs')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-relocate-')))
  process.env.ACUT_HOME = home
  const day = path.join(home, '2026-12-26')
  const expected = new Map()
  for (const name of ['甲 & <样例>', '乙']) {
    const base = path.join(day, name, 'Acut审片')
    const project = path.join(base, '同名.acut')
    const movie = path.join(base, '成片.mp4')
    fs.mkdirSync(base, { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=1', movie])
    dispatch(project, { action: 'submit_review', movie, name, requestId: name }, 'AI')
    dispatch(
      project,
      {
        action: 'apply',
        base: 1,
        ops: [{ op: 'annotate', id: 'a', text: name, frame: 8, shapes: [] }],
      },
      'human',
    )
    const row = catalog.summary(project)
    if (name === '乙')
      catalog.decide(project, {
        rev: row.rev,
        identity: row.identity,
        seq: 0,
        actor: '测试',
        approved: true,
        confirmed: 1,
      })
    expected.set(name, digest(project))
  }
  catalog.projects()
  function move(source, destination) {
    assert(fs.realpathSync(source).startsWith(home + path.sep))
    assert(path.resolve(destination).startsWith(home + path.sep) && !fs.existsSync(destination))
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.renameSync(source, destination)
  }
  const archive = path.join(home, '2026年12月', '2026-12-26')
  move(day, archive)
  const directory = path.join(archive, '乙', 'Acut审片')
  fs.copyFileSync(path.join(directory, '同名.acut'), path.join(directory, '另一个副本.acut'))
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home],
    env: { ...process.env, ACUT_HOME: home },
    timeout: 22000,
  })
  try {
    const page = await app.firstWindow()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    const button = (a) => page.locator('[data-act="' + a + '"]')
    const confirm = button('acceptMoves')
    const checked = () => page.locator('#moveChoices input:checked:not([value=""])').count()
    const settled = () => page.waitForFunction(() => !wait.open && document.querySelector('#moves').hidden)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 690))
    await confirm.waitFor()
    assert.equal(await checked(), 1)
    assert.equal(await page.locator('#moveChoices fieldset').count(), 2)
    assert((await page.locator('#moveChoices').innerText()).includes('甲 & <样例>'))
    assert.equal(await page.locator('dialog[open]').count(), 0)
    assert(catalog.projects().every((row) => row.unavailable))
    await page.locator('#moveChoices label').filter({ hasText: '/乙/Acut审片/同名.acut' }).click()
    assert.equal(await checked(), 2)
    assert.match(await confirm.textContent(), /确认接回 2 条/)
    await page.locator('#shelfQuery').fill('甲')
    assert.match(await confirm.textContent(), /确认接回 1 条/)
    assert.equal(await page.locator('#moveChoices fieldset:visible').count(), 1)
    await page.locator('#shelfClear').click()
    assert.match(await confirm.textContent(), /确认接回 2 条/)
    assert(await page.evaluate(() => document.querySelector('#workspace').scrollWidth <= innerWidth))
    await confirm.click()
    await settled()
    function verify(root) {
      const rows = catalog.projects()
      assert.equal(rows.length, 2)
      for (const row of rows) {
        assert.equal(row.file, path.join(root, row.name, 'Acut审片', '同名.acut'))
        assert.equal(digest(row.file), expected.get(row.name))
        assert.deepEqual(row.missing, [])
        assert.equal(row.pending, 1)
        assert.equal(!!row.approval?.approved, row.name === '乙')
      }
    }
    verify(archive)
    await button('history:1').click()
    await page.locator('.historyDecision').waitFor()
    assert.match(await page.locator('.historyDecision').textContent(), /通过/)
    await button('history:1').click()
    // An unrelated directory is deliberately outside the automatic search.
    const elsewhere = path.join(home, '其它位置', '新文件夹')
    move(archive, elsewhere)
    await button('refreshList').click()
    await button('pickFolder').waitFor()
    assert.equal(await confirm.count(), 0)
    assert.match(await page.locator('#projects').innerText(), /暂时找不到这份审片记录/)
    assert(!(await page.locator('#projects').innerText()).includes(home))
    const original = page.locator('#projects .recordPath').first()
    assert.equal(await original.locator('summary').innerText(), '查看原地址')
    await original.locator('summary').click()
    const originalFile = catalog.projects()[0].file
    assert.equal(await original.locator('.filepath').innerText(), originalFile)
    await app.evaluate(({ clipboard }) => {
      clipboard.writeText = (text) => (globalThis.copiedAddress = text)
    })
    await original.locator('[data-copy-path]').click()
    await page.locator('#toast').filter({ hasText: '已复制地址' }).waitFor()
    assert.equal(await app.evaluate(() => globalThis.copiedAddress), originalFile)
    await original.locator('summary').click()
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async (_win, options) => {
        if (!options.properties.includes('openDirectory')) throw Error('应选择文件夹')
        return { filePaths: [file], canceled: false }
      }
    }, elsewhere)
    await button('pickFolder').click()
    await confirm.waitFor()
    const single = page.locator('#moveChoices input[type="checkbox"]')
    await single.uncheck()
    assert(await confirm.isDisabled())
    await button('pickFolder').click()
    await page.waitForFunction(() => !wait.open)
    assert.equal(await checked(), 0)
    await single.check()
    await page.locator('#moveChoices label').filter({ hasText: '/乙/Acut审片/同名.acut' }).click()
    assert.equal(await checked(), 2)
    await confirm.click()
    await settled()
    verify(elsewhere)
    const [first, second] = catalog.projects()
    const manual = path.join(home, '单独保存', '手动.acut')
    move(first.file, manual)
    await button('refreshList').click()
    await button('locateFile:0').waitFor()
    await app.evaluate(
      ({ dialog }, [wrong, right]) => {
        const choices = [wrong, right]
        dialog.showOpenDialog = async (_win, options) => {
          if (!options.properties.includes('openFile') || !options.filters[0].extensions.includes('acut'))
            throw Error('应选择审片记录')
          return { filePaths: [choices.shift()], canceled: false }
        }
      },
      [second.file, manual],
    )
    await button('locateFile:0').click()
    await page.locator('#toast').filter({ hasText: '不匹配' }).waitFor()
    assert(catalog.projects().find((row) => row.file === first.file).unavailable)
    await button('locateFile:0').click()
    await settled()
    assert.equal(catalog.projects()[0].file, manual)
    assert.equal(digest(manual), expected.get(first.name))
    assert.deepEqual(errors, [])
    console.log('relocate-desktop PASS')
  } finally {
    await app.close()
    assert(
      path.dirname(home) === fs.realpathSync(os.tmpdir()) && path.basename(home).startsWith('acut-relocate-'),
    )
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
