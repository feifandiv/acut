const { _electron } = require('playwright')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { dispatch } = require('../cli.cjs')
const { ffmpeg, digest } = require('../engine/media.cjs')

async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-handoff-')))
  process.env.ACUT_HOME = home
  const movie = path.join(home, '样例.mp4'),
    project = path.join(home, '不同的记录名.acut')
  const report = path.join(home, '用户另存 & 反馈.html'),
    other = path.join(home, '交接另存.html')
  const name = '今天 & 明天',
    id = 'sample-internal-abcdefgh'
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  let app
  try {
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', movie])
    run('submit_review', {
      movie,
      requestId: 'handoff-test',
      name,
      subtitles: [{ at: 25, end: 42, text: '原句' }],
    })
    const image = run('reviewFrame', { frame: 2 }),
      images = { original: image, thumb: image, marked: image }
    run('apply', {
      base: 1,
      ops: [
        { op: 'annotate', id, text: '降低配乐 <script>', frame: 2, shapes: [], images },
        {
          op: 'annotate',
          id: 'only-mark',
          text: '',
          frame: 8,
          shapes: [
            {
              kind: 'rect',
              points: [
                [0.2, 0.2],
                [0.5, 0.5],
              ],
            },
          ],
          images,
        },
      ],
    })
    const original = digest(project)
    const executablePath = process.argv[2]
    app = await _electron.launch({
      executablePath,
      args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + home, project],
      env: { ...process.env, ACUT_HOME: home },
    })
    const page = await app.firstWindow(),
      errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    const $ = (s) => page.locator(s),
      click = (act) =>
        $('[data-act="' + act + '"]:visible')
          .first()
          .click()
    await app.evaluate(
      ({ dialog, ipcMain, shell, BrowserWindow }, paths) => {
        BrowserWindow.getAllWindows()[0].setSize(1040, 690)
        globalThis.saves = []
        globalThis.revealed = []
        dialog.showSaveDialog = async (_, opts) => {
          globalThis.saves.push(opts.defaultPath)
          const filePath = paths.shift()
          return { canceled: !filePath, filePath }
        }
        shell.showItemInFolder = (file) => globalThis.revealed.push(file)
        // Exercise the real renderer/preload IPC without replacing the user's clipboard.
        ipcMain.removeHandler('copy')
        ipcMain.handle('copy', (_, value) => {
          if (globalThis.denyCopy) throw Error('测试拒绝')
          globalThis.copied = value
        })
      },
      [null, report, other],
    )
    await page.waitForFunction(
      () => document.querySelector('#frame') && !!prepared && !preview.opening && !wait.open,
    )
    await click('report')
    assert.match(await $('#reportStatus').innerText(), /预览 · 尚未保存/)
    assert.doesNotMatch(await $('#modal').innerText(), /sample-internal|\bv2\b/)
    assert.match(await $('#rows').innerText(), /仅画面标记/)
    await $('.reportDetail summary').first().click()
    assert.match(await $('#rows').innerText(), /批注编号/)
    assert.deepEqual(await app.evaluate(() => globalThis.saves), [])
    await click('download')
    await page.waitForFunction(() => !wait.open)
    assert(!fs.existsSync(report))
    assert.match(await $('#reportStatus').innerText(), /尚未保存/)
    await $('#rf').selectOption('review')
    assert.equal(await $('.reportRow').count(), 0)
    await click('download')
    await $('#reportStatus button').waitFor()
    assert((await $('#reportStatus').innerText()).includes(report))
    assert.deepEqual(
      await app.evaluate(() => globalThis.saves),
      [0, 1].map(() => path.join(home, name + '-审片报告.html')),
    )
    assert.deepEqual(await app.evaluate(() => globalThis.revealed), [])
    await $('#reportStatus button').click()
    await page.waitForFunction(() => !wait.open)
    assert.deepEqual(await app.evaluate(() => globalThis.revealed), [report])
    const html = fs.readFileSync(report, 'utf8')
    assert.equal(html.split('data:image/jpeg;base64,').length - 1, 4)
    assert(html.includes('&lt;script&gt;') && !html.includes('<script>') && !html.includes(home))
    assert(html.includes('技术详情') && html.includes(id))
    await click('close')
    await click('tab:proof')
    await $('.captionInput').first().fill('终稿')
    await click('send')
    await $('#handoffFeedback').waitFor({ state: 'attached' })
    assert.match(await $('.handoffSummary').innerText(), /2 条修改 · 1 处字幕终稿 · 0 处暂缓/)
    assert.match(await $('.taskList').innerText(), /终稿/)
    assert.match(await $('.taskList').innerText(), /仅画面标记/)
    assert.equal(await $('#prompt').isVisible(), false)
    assert.doesNotMatch(await $('#modal').innerText(), /ELECTRON_RUN_AS_NODE|submit_review|sample-internal/)
    const instruction = await $('#prompt').inputValue()
    for (const key of [
      'submit_review',
      'subtitleCount',
      'markOnly',
      'clarify',
      'replies',
      'ELECTRON_RUN_AS_NODE',
    ])
      assert(instruction.includes(key))
    await click('copy')
    await page.waitForFunction(() =>
      document.querySelector('#handoffFeedback').textContent.includes('已复制'),
    )
    assert.equal(await app.evaluate(() => globalThis.copied), instruction)
    assert.equal(digest(project), original)
    await app.evaluate(() => {
      globalThis.denyCopy = true
    })
    await click('copy')
    await $('#prompt').waitFor()
    assert.match(await $('#handoffFeedback').innerText(), /复制失败/)
    await click('download')
    await page.waitForFunction((p) => document.querySelector('#reportStatus').textContent.includes(p), other)
    assert.equal(fs.readFileSync(other, 'utf8'), html)
    assert.match(await $('#mtitle').innerText(), /交给 AI 修改/)
    await click('close')
    await click('report')
    assert((await $('#reportStatus').innerText()).includes(other))
    assert.equal(digest(project), original)
    await click('close')
    await click('send')
    await click('submitted')
    await page.waitForFunction(() => !modal.open && !committing)
    assert.equal(run('annotations').counts.sent, 2)
    await click('report')
    assert.match(await $('#reportStatus').innerText(), /尚未保存/)
    assert.equal(await $('#reportStatus button').count(), 0)
    assert.equal(fs.readFileSync(report, 'utf8'), html)
    assert.deepEqual(errors, [])
    console.log('handoff104-desktop PASS')
  } finally {
    if (app) await app.close()
    assert.equal(path.dirname(home), fs.realpathSync(os.tmpdir()))
    assert(path.basename(home).startsWith('acut-handoff-'))
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
