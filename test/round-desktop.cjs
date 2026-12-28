const { _electron } = require('playwright')
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { execFileSync } = require('node:child_process'),
  { dispatch } = require('../cli.cjs'),
  { ffmpeg, digest } = require('../engine/media.cjs')
const scene = require('./fixtures/scenes.cjs')
async function test() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-desk-')))
  console.log(home)
  process.env.ACUT_HOME = home
  const project = path.join(home, '去山里喝茶.acut'),
    movie = path.join(home, '去山里喝茶.mp4')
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
    '9',
    '-r',
    '25',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '12',
    movie,
  ])
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  run('submit_review', { movie, requestId: 'first' })
  const image = run('reviewFrame', { frame: 8 })
  const mark = {
    kind: 'rect',
    points: [
      [0.2, 0.3],
      [0.5, 0.6],
    ],
  }
  const note = (id, frame, text) => ({
    op: 'annotate',
    id,
    frame,
    text,
    shapes: [mark],
    images: { original: image, marked: image, thumb: image },
  })
  run('apply', {
    base: 1,
    ops: [
      note('a', 8, '片头保留两秒。'),
      note('z', 9, '这条已经改好了'),
      { ...note('range', 20, '字幕下移'), endFrame: 23 },
    ],
  })
  run('apply', { base: 2, ops: [{ op: 'noteStatus', id: 'z', status: 'resolved' }] })
  const original = digest(project)
  const executablePath = process.argv[2],
    args = [...(executablePath ? [] : ['.']), '--user-data-dir=' + home]
  const app = await _electron.launch({
    args,
    executablePath,
    env: { ...process.env, ACUT_HOME: home },
    timeout: 30000,
  })
  const p = await app.firstWindow(),
    errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  p.setDefaultTimeout(12000)
  const $ = (s) => p.locator(s),
    b = (a) => $('[data-act="' + a + '"]:visible').first(),
    click = (a) => b(a).click()
  const ready = () =>
    p.waitForFunction(
      () =>
        prepared &&
        !video.seeking &&
        !preview.opening &&
        !saving &&
        !committing &&
        !!document.querySelector('#frame'),
    )
  const shot = (k) => p.screenshot({ path: path.join(home, k + '.png'), scale: 'css' })
  const decision = async (accept) => {
    const got = p.waitForEvent('dialog').then(async (d) => {
      assert.match(d.message(), /还有 2 条未处理/)
      await (accept ? d.accept() : d.dismiss())
    })
    await click('decide:0')
    await got
  }
  try {
    await b('enter:0').waitFor()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800))
    assert.equal(await $('#newRelease').count(), 1)
    assert(!(await $('body').innerText()).includes('工程'))
    await shot('library')
    await click('updates')
    await $('#pref-news').waitFor()
    assert.equal(await $('.release b').first().textContent(), 'v' + require('../package.json').version)
    assert((await $('.release').first().innerText()).includes(require('../desktop/releases.js')[0][2]))
    await shot('updates')
    await click('backSettings')
    await p.reload()
    await b('enter:0').waitFor()
    assert.equal(await $('#newRelease').count(), 0)
    await decision(false)
    assert.equal(await b('decide:0').innerText(), '通过')
    await decision(true)
    await p.waitForFunction(() =>
      document.querySelector('.projectCounts').innerText.includes('另有 2 条未处理'),
    )
    await click('history:0')
    await $('.historyDecision').waitFor()
    await shot('approved')
    assert.equal(digest(project), original)
    await click('decide:0')
    await p.waitForFunction(() => document.querySelectorAll('.historyDecision').length === 2)
    assert.equal(digest(project), original)
    await click('enter:0')
    await ready()
    assert.equal(await $('#sort').inputValue(), 'status')
    await $('.note[data-act="pick:a"]').click()
    await ready()
    await $('#memo').fill('A 原文')
    await p.keyboard.press('Shift+Enter')
    await p.keyboard.insertText('第二行')
    await $('#memo').evaluate((e) =>
      e.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          isComposing: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    )
    assert.equal(run('head'), 3)
    await p.keyboard.press('Enter')
    await p.waitForFunction(() => snap.rev === 4 && !saving)
    assert.equal(await p.evaluate(() => document.activeElement.id), 'frame')
    const a = run('annotations', { id: 'a' }).annotations[0]
    assert.equal(a.text, 'A 原文\n第二行')
    await p.keyboard.press('ArrowRight')
    await ready()
    assert.deepEqual(
      await p.evaluate(() => [frame, current, draft.shapes.length, document.querySelector('#memo').value]),
      [9, null, 0, ''],
    )
    assert(
      await p.evaluate(() => {
        let c = document.querySelector('#frame')
        let copy = document.createElement('canvas')
        copy.width = c.width
        copy.height = c.height
        copy.getContext('2d').drawImage(video, 0, 0, c.width, c.height)
        return copy.toDataURL() === c.toDataURL()
      }),
    )
    await $('#memo').fill('B 新增')
    await p.keyboard.press('Enter')
    await p.waitForFunction(() => !saving && snap.rev === 5)
    const batch = run('annotations')
    assert.equal(batch.total, 4)
    assert.deepEqual(run('annotations', { id: 'a' }).annotations[0], a)
    assert(batch.annotations.some((n) => n.id !== 'a' && n.frame === 9 && n.text === 'B 新增'))
    assert.equal(await $('.pin.today').count(), 3)
    await shot('saved')
    await p.keyboard.press('Space')
    await p.waitForFunction(() => playing && frame > 10 && !current)
    await p.keyboard.press('Space')
    await ready()
    await $('#speed').selectOption('1.5')
    assert(
      await p.evaluate(() => !playing && document.activeElement.id === 'frame' && video.playbackRate === 1.5),
    )
    await $('#speed').focus()
    await p.keyboard.press('Space')
    await p.waitForFunction(() => playing && video.playbackRate === 1.5)
    await $('#speed').selectOption('2')
    assert(await p.evaluate(() => playing && speed === 2))
    await p.keyboard.press('Space')
    await ready()
    assert(await p.evaluate(() => !playing && speed === 2))
    await $('.note[data-act="pick:range"]').click()
    await ready()
    await p.evaluate(() => jump(23))
    await ready()
    assert.equal(await $('#memo').inputValue(), '字幕下移')
    await p.evaluate(() => jump(24))
    await ready()
    assert.equal(await $('#memo').inputValue(), '')
    await p.evaluate(() => {
      window.confirm = () => false
    })
    await $('#memo').fill('草稿要保留')
    await click('next')
    assert.equal(await $('#memo').inputValue(), '草稿要保留')
    assert.equal(await p.evaluate(() => frame), 24)
    await click('cancel')
    await ready()
    await p.evaluate(() => {
      window.steps = []
      window.times = []
      const orig = jump
      jump = (f) => {
        orig(f)
        steps.push(frame)
        times.push(Math.round(performance.now()))
      }
      for (const event of ['pointerup', 'pointerdown', 'pointerleave', 'blur', 'visibilitychange'])
        window.addEventListener(
          event,
          (e) => {
            if (event !== 'pointerleave' || e.target.dataset?.act === 'next')
              times.push(event + ' ' + Math.round(performance.now()))
          },
          true,
        )
    })
    await b('next').hover()
    await p.mouse.down()
    await p.waitForTimeout(2000)
    await p.mouse.up()
    await ready()
    const frames = await p.evaluate(() => steps)
    console.log('连续 2 秒', frames.length, '帧', await p.evaluate(() => times))
    assert(frames.length >= 28 && frames.every((f, i) => f === 25 + i))
    await p.waitForTimeout(200)
    assert.equal(await p.evaluate(() => frame), frames.at(-1))
    assert.deepEqual(errors, [])
    console.log('round desktop PASS')
  } catch (e) {
    await shot('error')
    console.error((await $('body').innerText()).slice(-450))
    await p.evaluate(() => {
      dirty = false
    })
    throw e
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
