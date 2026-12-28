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
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-ui101-')))
  console.log(home)
  const project = path.join(home, '人间清醒.acut'),
    movie = path.join(home, '母版.mp4'),
    executablePath = process.argv[2]
  const args = [...(executablePath ? [] : ['.']), '--user-data-dir=' + home, '--editor']
  const env = { ...process.env, ACUT_HOME: home }
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-loop',
    '1',
    '-i',
    scene(home),
    '-vf',
    'scale=960:540',
    '-t',
    '4',
    '-pix_fmt',
    'yuv420p',
    movie,
  ])
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  process.env.ACUT_HOME = home
  const send = dispatch(project, { action: 'submit_review', movie, requestId: 'case1' }, 'AI')
  const instructions = [
    '画面再留半秒',
    '向下挪一点',
    '把第二处字改小',
    '改一下配乐',
    '再核一下转场',
    '已确认',
  ]
  run('apply', {
    base: send.rev,
    ops: instructions.map((text, i) => ({
      op: 'annotate',
      id: 'R00' + i,
      text,
      frame: [0, 12, 12, 53, 71, 80][i],
      endFrame: [0, 19, 12, 53, 71, 80][i],
      shapes: [],
    })),
  })
  run('apply', {
    base: 2,
    ops: [
      { op: 'noteStatus', id: 'R005', status: 'resolved' },
      { op: 'respond', id: 'R004', response: '请复核' },
    ],
  })
  const app = await _electron.launch({ args, env, executablePath, timeout: 22000 })
  const p = await app.firstWindow(),
    errors = []
  p.setDefaultTimeout(9000)
  p.on('pageerror', (e) => {
    console.log('ERR', e)
    errors.push(e.message)
  })
  p.on('dialog', (d) => d.accept().catch(() => {}))
  const $ = (s) => p.locator(s),
    b = (a) => $('[data-act="' + a + '"]:visible').first(),
    click = (a) => b(a).click(),
    shot = (k) => p.screenshot({ path: path.join(home, k + '.png'), scale: 'css' }),
    ready = () =>
      p.waitForFunction(
        () =>
          document.querySelector('#frame') && !wait.open && !preview.opening && !!prepared && !video.seeking,
      )
  const drag = async (from, to) => {
    const r = await $('#frame').boundingBox(),
      xy = ([x, y]) => [r.x + x * r.width, r.y + y * r.height]
    await p.mouse.move(...xy(from))
    await p.mouse.down()
    await p.mouse.move(...xy(to), { steps: 6 })
    await p.mouse.up()
  }
  try {
    await b('enter:0').waitFor()
    await shot('list')
    assert.equal(await $('[data-act=editor]').count(), 0)
    await click('history:0')
    await $('.autoSaves summary').click()
    await b('past:0-2').waitFor()
    const prior = digest(project)
    await click('past:0-2')
    await ready()
    assert.equal(await $('#memo').count(), 0)
    assert.equal(await p.evaluate(() => snap.rev), 2)
    assert(
      await p.evaluate(async () => {
        try {
          await call('apply', { base: 3, ops: [{ op: 'removeNote', id: 'R001' }] })
          return false
        } catch (e) {
          return e.message.includes('只读')
        }
      }),
    )
    assert.equal(digest(project), prior)
    await click('latest')
    await ready()
    assert.equal(await p.evaluate(() => snap.rev), 3)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 690))
    await p.waitForTimeout(280)
    await shot('narrow')
    const check = await p.evaluate(() => [
      document.querySelector('header').offsetHeight,
      document.querySelector('header').scrollWidth <= innerWidth,
      document.querySelector('#editor').offsetTop < document.querySelector('#list').offsetTop,
      document.querySelector('#list').clientHeight,
    ])
    console.log('layout', check)
    assert(check[0] === 50 && check[1] && check[2] && check[3] >= 90)
    // A native window resize/blur can dismiss the tooltip during its 180 ms delay.
    // Re-enter the button in that case; still require the real visible popover.
    for (let attempt = 0; ; attempt++) {
      await p.mouse.move(1, 1)
      await b('prevnote').hover()
      try {
        await p.waitForFunction(
          () => {
            const tip = document.querySelector('#controlHint')
            return tip.matches(':popover-open') && tip.textContent.includes('上一条批注：')
          },
          null,
          { timeout: 1600 },
        )
        break
      } catch (e) {
        if (e.name !== 'TimeoutError' || attempt >= 2) throw e
      }
    }
    await click('tool:rect')
    await drag([0.16, 0.15], [0.42, 0.46])
    await click('color:1')
    await drag([0.3, 0.35], [0.56, 0.58])
    await click('tool:arrow')
    await drag([0.2, 0.61], [0.33, 0.78])
    await drag([0.65, 0.33], [0.76, 0.65])
    await click('tool:pen')
    await drag([0.63, 0.16], [0.83, 0.17])
    await click('tool:move')
    await drag([0.35, 0.4], [0.39, 0.45])
    assert.equal(await p.evaluate(() => selectedMark), 1)
    await drag([0.6, 0.63], [0.65, 0.7])
    assert((await p.evaluate(() => draft.shapes[1].p[1][0])) > 0.63)
    await drag([0.76, 0.65], [0.8, 0.75])
    await drag([0.65, 0.33], [0.7, 0.35])
    const arrow = await p.evaluate(() => draft.shapes[3])
    assert(arrow.p[0][0] > 0.68 && arrow.p[1][1] > 0.72)
    await drag([0.73, 0.165], [0.74, 0.26])
    assert.equal(await p.evaluate(() => selectedMark), 4)
    await click('color:2')
    assert.equal(await p.evaluate(() => draft.shapes[4].color), '#62d4e7')
    await p.keyboard.press('Backspace')
    assert.equal(await p.evaluate(() => draft.shapes.length), 4)
    await click('undo')
    assert.equal(await p.evaluate(() => draft.shapes.length), 5)
    await click('undo')
    assert.equal(await p.evaluate(() => draft.shapes[4].color), '#ffda62')
    await click('clear')
    await click('undo')
    assert.equal(await p.evaluate(() => draft.shapes.length), 5)
    await $('#memo').fill('画面里两个方框都要保留，箭头指向落点。')
    await $('#sort').selectOption('desc')
    assert.equal(await $('.note').first().getAttribute('data-act'), 'pick:R005')
    assert.equal(await $('#memo').inputValue(), '画面里两个方框都要保留，箭头指向落点。')
    await click('account')
    await click('profileEdit:')
    await $('#accountName').fill('试用')
    await click('profileSave:')
    await $('#pref-profile').waitFor()
    assert((await $('#pref-profile').textContent()).includes('试用'))
    await click('prefPage:look')
    assert.equal(await $('#safe').count(), 0)
    await click('prefPage:connect')
    await $('#connections article').first().waitFor()
    await shot('connect')
    await click('backSettings')
    assert.equal(await $('#memo').inputValue(), '画面里两个方框都要保留，箭头指向落点。')
    await click('save')
    await p.waitForFunction(() => !wait.open && snap?.rev === 4)
    assert.equal(run('annotations', { id: 'R000' }).annotations[0].tipsPx.length, 2)
    await p.reload()
    await ready()
    await shot('marks')
    assert.equal(await $('#sort').inputValue(), 'desc')
    assert.equal(await p.evaluate(() => draft.shapes.length), 5)
    await click('tab:agent')
    await b('raw').focus()
    await p.keyboard.press('Enter')
    await $('#rawData').waitFor()
    assert.equal(JSON.parse(await $('#rawData').textContent()).shapes.length, 5)
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !modal.open)
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.act), 'raw')
    await click('tab:desk')
    await ready()
    await click('filter:all')
    await click('pick:R003')
    await ready()
    await click('nextnote')
    await ready()
    assert.equal(await p.evaluate(() => sel), 'R001')
    await click('menu')
    await click('home')
    await b('enter:0').waitFor()
    await click('settings')
    await click('prefPage:account')
    assert((await $('#pref-profile').textContent()).includes('试用'))
    await $('#prefSearch').fill('本机资料')
    await click('prefJump:profile')
    await click('profileEdit:')
    await $('#accountName').fill('新名字')
    await $('#content button').click()
    assert((await $('#pref-profile').textContent()).includes('新名字'))
    assert.equal(await $('[data-act^="switchUser"],[data-act^="logout"]').count(), 0)
    await click('backSettings')
    await p.reload()
    await b('enter:0').waitFor()
    const key = 'case2'
    const cli = executablePath
      ? path.resolve(executablePath, '../../Resources/app/cli.cjs')
      : path.resolve('cli.cjs')
    const submit = () =>
      JSON.parse(
        execFileSync(
          executablePath || process.execPath,
          [cli, project, 'submit_review', JSON.stringify({ movie, requestId: key })],
          { env: { ...env, ELECTRON_RUN_AS_NODE: '1' } },
        ),
      )
    const submission = submit()
    assert(submit().reused)
    await p.waitForFunction(() => document.querySelectorAll('.projectEntry').length === 2)
    const moved = path.join(home, '已移动.acut')
    fs.renameSync(submission.project, moved)
    await click('refreshList')
    await b('locateFile:0').waitFor()
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = async () => ({ filePaths: [f] })
    }, moved)
    await click('locateFile:0')
    await p.waitForFunction(
      () => document.querySelector('#projects').textContent.includes('已移动.acut') && !wait.open,
    )
    assert.equal(await $('.projectEntry').count(), 2)
    assert.deepEqual(errors, [])
    console.log('review101-desktop PASS')
  } catch (e) {
    console.log(e)
    await p.evaluate(() => (dirty = false))
    await shot('error')
    console.log((await $('body').innerText()).slice(-650))
    throw e
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
