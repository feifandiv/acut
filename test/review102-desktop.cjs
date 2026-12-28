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
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-102-')))
  console.log(home)
  const project = path.join(home, '人间清醒.acut'),
    movie = path.join(home, '体验视频.mp4'),
    executablePath = process.argv[2]
  const args = [...(executablePath ? [] : ['.']), '--user-data-dir=' + home]
  const env = { ...process.env, ACUT_HOME: home }
  const image = scene(home)
  execFileSync(ffmpeg, [
    '-v',
    'error',
    '-loop',
    '1',
    '-i',
    image,
    '-vf',
    'scale=960:540,eq=brightness=-0.1',
    '-t',
    '6',
    '-pix_fmt',
    'yuv420p',
    movie,
  ])
  const run = (action, q = {}, by = 'human') => dispatch(project, { action, ...q }, by)
  process.env.ACUT_HOME = home
  const send = run('submit_review', { movie, requestId: 'demo102' }, 'AI')
  const app = await _electron.launch({ args, env, executablePath, timeout: 24000 })
  const p = await app.firstWindow(),
    errors = []
  p.setDefaultTimeout(7500)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e)
  })
  const $ = (s) => p.locator(s),
    b = (a) => $((a.startsWith('pick:') ? '.note' : '') + '[data-act="' + a + '"]:visible').first(),
    click = (a) => b(a).click(),
    shot = (k) => p.screenshot({ path: path.join(home, k + '.png'), scale: 'css' }),
    ready = () =>
      p.waitForFunction(
        () =>
          document.querySelector('#frame') && !wait.open && !preview.opening && !!prepared && !video.seeking,
      )
  const state = () =>
    p.evaluate(() => ({
      frame,
      sel,
      dirty,
      tab,
      text: draft.text,
      rev: snap.rev,
      items: ordered().map((n) => n.id),
    }))
  const saved = async () =>
    p.waitForFunction(() => !saving && !committing && !reviewActions.locked && !video.seeking)
  const type = async (text) => $('#memo').fill(text)
  const action = async (k) => {
    await click(k)
    await saved()
  }
  const waitRev = (rev) =>
    p.waitForFunction((r) => snap?.rev === r && !saving && !committing && !reviewActions.locked, rev)
  const mode = async (value) => {
    await click('settings')
    await click('prefPage:look')
    await $('input[value=' + value + ']').check()
    await click('backSettings')
  }
  try {
    await b('enter:0').waitFor()
    const legacy = {
      active: '2',
      users: [
        { id: '1', name: '旧昵称' },
        { id: '2', name: '小川', mark: '川', guide: true },
      ],
    }
    await p.evaluate((d) => localStorage.setItem('acut.profiles.v1', JSON.stringify(d)), legacy)
    await p.reload()
    await b('enter:0').waitFor()
    assert.match(await $('#avatar').textContent(), /川小川/)
    await mode('light')
    await click('menu')
    assert.equal(await b('home').count(), 0)
    await click('close')
    await click('enter:0')
    await ready()
    assert((await b('prevnote').isDisabled()) && (await b('nextnote').isDisabled()))
    assert.equal(await b('guide').textContent(), '显示安全线')
    const clean = await p.evaluate(() => evidence(draft))
    await click('guide')
    assert.deepEqual(await p.evaluate(() => evidence(draft)), clean)
    await click('visible')
    assert(await p.evaluate(() => !visible && document.body.classList.contains('guide')))
    await click('visible')
    const drag = async (a, c) => {
      const r = await $('#frame').boundingBox(),
        xy = ([x, y]) => [r.x + x * r.width, r.y + y * r.height]
      await p.mouse.move(...xy(a))
      await p.mouse.down()
      await p.mouse.move(...xy(c), { steps: 5 })
      await p.mouse.up()
    }
    await click('add')
    await ready()
    await click('tool:rect')
    await drag([0.3, 0.34], [0.68, 0.54])
    await click('tool:arrow')
    await drag([0.5, 0.54], [0.5, 0.72])
    await b('undo').hover()
    await p.waitForTimeout(280)
    assert.equal(await $('#controlHint').textContent(), '撤回上一步审阅操作')
    await action('undo')
    assert.equal(await p.evaluate(() => draft.shapes.length), 1)
    await action('redo')
    assert.equal(await p.evaluate(() => draft.shapes.length), 2)
    await type('标题下移一点，保持原来的字号。')
    await p.evaluate(() => {
      window.oldEvidence = evidence
      evidence = async (n) => {
        await new Promise((r) => setTimeout(r, 400))
        return oldEvidence(n)
      }
    })
    await click('save')
    await p.waitForTimeout(222)
    assert.equal(await $('#saved').textContent(), '保存中…')
    assert(await p.evaluate(() => !wait.open && document.activeElement.dataset.act === 'save'))
    await p.evaluate(() => document.querySelector('[data-act=save]').click())
    await type('保存期间继续写')
    await saved()
    assert.equal((await state()).rev, 2)
    assert.equal(await $('#memo').inputValue(), '保存期间继续写')
    assert((await state()).dirty)
    await p.evaluate(() => {
      evidence = async () => {
        throw Error('截图失败')
      }
    })
    await action('save')
    await shot('saveFailed')
    assert.match(await $('#saveProblem').textContent(), /截图失败/)
    assert((await state()).dirty)
    await p.evaluate(() => (evidence = oldEvidence))
    await action('save')
    assert.equal((await state()).rev, 3)
    assert.equal(await $('#saved').textContent(), '已保存')
    await p.keyboard.press('Control+z')
    await waitRev(4)
    assert.match((await state()).text, /标题下移/)
    await p.keyboard.press('Control+Shift+z')
    await waitRev(5)
    assert.match((await state()).text, /保存期间/)
    await p.keyboard.press('Meta+z')
    await waitRev(6)
    await p.keyboard.press('Meta+Shift+z')
    await waitRev(7)
    await $('#memo').focus()
    await p.keyboard.press('End')
    await p.keyboard.insertText('甲')
    await p.keyboard.press('Control+z')
    await p.waitForTimeout(180)
    assert(!(await $('#memo').inputValue()).includes('甲'))
    assert.equal((await state()).rev, 7)
    await pageConfirm(p, true)
    await action('delete')
    assert.equal(run('annotations').total, 0)
    await action('undo')
    assert.equal(run('annotations').total, 1)
    await action('redo')
    assert.equal(run('annotations').total, 0)
    await action('undo')
    const id = (await state()).sel
    const ref = run('annotations').annotations[0]
    const imgs = Object.fromEntries(
      Object.entries(ref.images).map(([key, f]) => [
        key,
        'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'),
      ]),
    )
    const ops = [10, 10, 32, 42, 55, 65, 80].map((f, i) => ({
      op: 'annotate',
      id: 'R0' + i,
      frame: f,
      text: [
        '让标题晚一点出现',
        '这里再停留一会儿',
        '右边这块太亮了',
        '画面往左一点',
        '标题改为「人间清醒」',
        '留出一点空白',
        '结尾慢一些',
      ][i],
      shapes: ref.shapes,
      images: imgs,
    }))
    run('apply', { base: run('head'), ops })
    run('apply', {
      base: run('head'),
      ops: [
        { op: 'respond', id: 'R02', frame: 32, response: '已调整' },
        { op: 'respond', id: 'R03', frame: 42, response: '已调整' },
        { op: 'noteStatus', id: 'R04', status: 'resolved' },
        { op: 'noteStatus', id: 'R05', status: 'resolved' },
      ],
    })
    await click('reload')
    await ready()
    assert((await b('undo').isDisabled()) && (await b('redo').isDisabled()))
    const one = await state()
    await click('pick:R00')
    await ready()
    await click('nextnote')
    await ready()
    assert.equal((await state()).sel, 'R01')
    assert.equal(await $('#memo').inputValue(), '这里再停留一会儿')
    await type('没有保存')
    await pageConfirm(p, false)
    await click('nextnote')
    assert.equal(await $('#memo').inputValue(), '没有保存')
    assert.equal((await state()).sel, 'R01')
    await click('cancel')
    await ready()
    for (const direction of ['asc', 'desc']) {
      await $('#sort').selectOption(direction)
      for (const k of ['all', 'fresh', 'review']) {
        await click('filter:' + k)
        const order = await $('.note').evaluateAll((items) =>
          items.map((x) => decodeURIComponent(x.dataset.act.split(':')[1])),
        )
        assert(order.length >= 2)
        await click('pick:' + order.at(-1))
        await ready()
        await click('nextnote')
        await ready()
        assert.equal((await state()).sel, order[0])
        await click('prevnote')
        await ready()
        assert.equal((await state()).sel, order.at(-1))
        assert.equal(await $('.note.active').count(), 1)
        assert.equal((await state()).frame, run('annotations', { id: order.at(-1) }).annotations[0].frame)
      }
    }
    await click('filter:all')
    await click('pick:R04')
    await ready()
    await click('filter:fresh')
    assert(!(await state()).items.includes('R04'))
    await click('nextnote')
    await ready()
    const after = await state()
    assert.equal(after.sel, after.items[0])
    await click('filter:all')
    await click('pick:R02')
    await ready()
    await click('tab:agent')
    await click('nextnote')
    assert.equal((await state()).sel, 'R00')
    await click('prevnote')
    await shot('agent')
    await click('raw')
    await shot('raw')
    await click('close')
    await click('tab:desk')
    await ready()
    await click('contrast')
    await $('#split').waitFor()
    await shot('compare')
    await click('close')
    await click('nextnote')
    assert.equal((await state()).sel, 'R00')
    await click('prevnote')
    await click('contrast')
    await $('#split').waitFor()
    await click('close')
    await action('accept')
    assert.equal(run('annotations', { id: 'R02' }).annotations[0].status, 'resolved')
    assert.equal((await state()).sel, 'R03')
    await click('tab:desk')
    await ready()
    await action('undo')
    assert.equal(run('annotations', { id: 'R02' }).annotations[0].status, 'review')
    await action('redo')
    await click('filter:review')
    await click('nextnote')
    assert.equal((await state()).sel, 'R03')
    assert(await b('prevnote').isDisabled())
    await click('filter:all')
    await click('tab:desk')
    await ready()
    await shot('desk')
    await click('tool:move')
    await drag([0.33, 0.38], [0.33, 0.38])
    await shot('selected')
    await click('menu')
    assert.equal(await $('#content button').first().textContent(), '返回审片列表')
    await shot('menu')
    await click('close')
    await click('report')
    await shot('report')
    await click('close')
    await click('send')
    await shot('send')
    await click('close')
    await p.evaluate(() => {
      window.stepTrace = []
      for (const tag of [
        'pointerdown',
        'pointerup',
        'pointerleave',
        'pointercancel',
        'blur',
        'focusout',
        'lostpointercapture',
        'seeked',
        'visibilitychange',
      ]) {
        window.addEventListener(
          tag,
          (e) =>
            stepTrace.push([
              Math.round(performance.now()),
              tag,
              e.target?.dataset?.act || e.target?.tagName,
              frame,
              video.seeking,
            ]),
          true,
        )
      }
    })
    const from = (await state()).frame
    await click('next')
    await ready()
    assert.equal((await state()).frame, from + 1)
    await b('next').hover()
    await p.mouse.down()
    await p.waitForTimeout(660)
    await p.mouse.up()
    await ready()
    const held = (await state()).frame
    console.log('steps', await p.evaluate(() => stepTrace))
    assert(held >= from + 4)
    await p.waitForTimeout(180)
    assert.equal((await state()).frame, held)
    await b('prev').focus()
    await p.keyboard.down('Space')
    await p.waitForTimeout(550)
    await p.keyboard.up('Space')
    await ready()
    assert((await state()).frame < held - 1)
    await b('next').focus()
    await p.keyboard.down('Enter')
    await p.waitForTimeout(550)
    await p.keyboard.press('Escape')
    const stop = (await state()).frame
    await p.waitForTimeout(200)
    await p.keyboard.up('Enter')
    assert.equal((await state()).frame, stop)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 690))
    await click('pick:R00')
    await ready()
    await shot('narrow')
    assert(await p.evaluate(() => document.querySelector('header').scrollWidth <= innerWidth))
    await b('guide').hover()
    await p.waitForTimeout(300)
    await shot('tip')
    await click('account')
    const pickPhoto = (file) =>
      app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ filePaths: [file] })
      }, file)
    await pickPhoto(image)
    await click('photo')
    await $('#avatar img').waitFor()
    assert.equal(await $('#avatar img').evaluate((i) => i.naturalWidth), 192)
    await pickPhoto(path.join(home, 'nonexistent.jpg'))
    await click('photo')
    await p.waitForFunction(() => document.querySelector('#photoError').textContent.length > 0)
    assert(await $('#avatar img').isVisible())
    await click('profileEdit:')
    await $('#accountName').fill('   ')
    await click('profileSave:')
    assert(await $('#accountName').isVisible())
    await $('#accountName').fill('小川')
    await click('profileSave:')
    await shot('profile')
    for (const k of ['connect', 'look', 'keys', 'files', 'about']) {
      await click('prefPage:' + k)
      if (k === 'connect') await $('#connections article').first().waitFor()
      await shot(k)
    }
    assert.equal(await $('.release').count(), require('../desktop/releases.js').length)
    await $('#prefSearch').fill('预览安全区')
    assert.equal(await $('#prefsBody .line').count(), 0)
    await $('#prefSearch').fill('版本')
    await shot('search')
    await click('backSettings')
    await click('menu')
    await click('home')
    await b('enter:0').waitFor()
    await shot('library')
    await click('history:0')
    await $('.autoSaves summary').click()
    await click('past:0-' + one.rev)
    await ready()
    assert(await b('undo').isDisabled())
    await click('nextnote')
    await ready()
    assert.equal((await state()).sel, 'R06')
    await shot('history')
    await p.reload()
    await ready()
    assert(await p.evaluate(() => readonly))
    await click('latest')
    await ready()
    await p.reload()
    await ready()
    assert.equal(await p.evaluate(() => document.documentElement.dataset.appearance), 'light')
    assert(await $('#avatar img').isVisible())
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('acut.profiles.v1'))), legacy)
    assert.equal(await b('guide').textContent(), '隐藏安全线')
    await pageConfirm(p, true)
    await click('tool:pen')
    await ready()
    for (let i = 0; i < 31; i++) await drag([0.2, 0.2 + i * 0.005], [0.25, 0.2 + i * 0.005])
    for (let i = 0; i < 30; i++) await action('undo')
    assert(await b('undo').isDisabled())
    assert(!(await b('redo').isDisabled()))
    await click('clear')
    assert(await b('redo').isDisabled())
    await click('cancel')
    await ready()
    await p.evaluate(() => jump(0))
    await ready()
    await click('prev')
    await ready()
    assert.equal((await state()).frame, 0)
    await b('next').hover()
    await p.mouse.down()
    await p.mouse.move(30, 400)
    const left = (await state()).frame
    await p.waitForTimeout(500)
    await p.mouse.up()
    assert.equal((await state()).frame, left)
    await p.evaluate(() => jump(duration() - 1))
    await ready()
    await click('next')
    await ready()
    assert.equal((await state()).frame, 149)
    for (const theme of ['dark', 'system', 'light']) {
      await mode(theme)
      await click('tab:desk')
      await ready()
      await click('nextnote')
      await ready()
      await click('tab:agent')
      await click('raw')
      await click('close')
      await click('tab:desk')
      await click('pick:R03')
      await click('contrast')
      await $('#split').waitFor()
      await click('close')
      await click('tab:desk')
      await ready()
      await click('report')
      await click('close')
      await click('menu')
      await click('home')
      await b('enter:0').waitFor()
      await click('enter:0')
      await ready()
    }
    await click('menu')
    await click('home')
    await b('enter:0').waitFor()
    fs.renameSync(project, project + '.moved')
    await click('refreshList')
    await b('locateFile:0').waitFor()
    await shot('missing')
    fs.renameSync(project + '.moved', project)
    await click('refreshList')
    await b('enter:0').waitFor()
    assert.deepEqual(errors, [])
    console.log('review102 PASS')
  } catch (e) {
    console.log(e)
    await shot('error')
    console.log((await $('body').innerText()).slice(-500))
    await p.evaluate(() => (dirty = false))
    throw e
  } finally {
    await app.close()
  }
}
async function pageConfirm(p, answer) {
  await p.evaluate((value) => (window.confirm = () => value), answer)
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
