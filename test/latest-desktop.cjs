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
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-latest-')))
  console.log(home)
  process.env.ACUT_HOME = home
  const project = path.join(home, '读书随笔.acut'),
    executablePath = process.argv[2],
    args = [...(executablePath ? [] : ['.']), '--user-data-dir=' + home]
  const make = (name, src) => {
    const file = path.join(home, name + '.mp4')
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-loop',
      '1',
      '-i',
      src,
      '-f',
      'lavfi',
      '-i',
      'sine=d=8',
      '-vf',
      'scale=960:540',
      '-c:a',
      'aac',
      '-t',
      '8',
      '-r',
      '25',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      file,
    ])
    return file
  }
  const movie = make('第一版', scene(home, 'dawn')),
    second = make('第二版', scene(home, 'dusk'))
  const run = (action, q = {}) => dispatch(project, { action, ...q }, 'human')
  const track = [
    { at: 0, end: 25, text: '值得吗。' },
    { at: 25, end: 50, text: '这是第二句。' },
    { at: 50, end: 98, text: '给自己一点时间。' },
    { at: 98, end: 150, text: '再多读一页。' },
    { at: 150, end: 199, text: '下次见。' },
  ]
  run('submit_review', { movie, requestId: 'cut1', subtitles: track })
  const images = run('reviewFrame', { frame: 10 })
  const note = (id, frame, text) => ({
    op: 'annotate',
    id,
    frame,
    text,
    shapes: [],
    images: { original: images, marked: images, thumb: images },
  })
  run('apply', {
    base: 1,
    ops: [
      note('A', 10, '这里的太阳有点挡字。请把画面往右移。'),
      note('B', 30, '保留原句。'),
      note('C', 70, '这个镜头太亮了。'),
      note('D', 90, '字幕往上一点。'),
    ],
  })
  run('apply', { base: 2, ops: [{ op: 'reviewSubmit' }] })
  run('submit_review', {
    movie: second,
    base: 3,
    requestId: 'cut2',
    subtitles: track.map((v, i) => (i ? v : { ...v, text: '新版值得吗。' })),
    replies: [
      { id: 'A', frame: 18, response: '已把太阳移到右边。', locationReason: '片头增加了 8 帧。' },
      { id: 'B', frame: 35, response: '请核对原句。' },
      { id: 'C', frame: 70, response: '已降低画面亮度。' },
      { id: 'D', clarify: true, response: '未能确定新版位置，请确认是否指片尾。' },
    ],
  })
  const app = await _electron.launch({
    args,
    env: { ...process.env, ACUT_HOME: home },
    executablePath,
    timeout: 24000,
  })
  const p = await app.firstWindow(),
    errors = []
  p.setDefaultTimeout(9000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  const $ = (s) => p.locator(s),
    b = (a) => $('[data-act="' + a + '"]:visible').first(),
    click = (a) => b(a).click(),
    shot = (k) => p.screenshot({ path: path.join(home, k + '.png'), scale: 'css' })
  const ready = () =>
    p.waitForFunction(
      () =>
        prepared &&
        document.querySelector('#frame') &&
        !preview.opening &&
        !video.seeking &&
        !saving &&
        !committing,
    )
  const match = async (id) =>
    p.waitForFunction((id) => sel === id && document.querySelector('.reviewDetail') && !committing, id)
  try {
    await b('enter:0').waitFor()
    await click('enter:0')
    await ready()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800))
    await click('add')
    await ready()
    assert(await p.evaluate(() => document.activeElement.id === 'memo'))
    await $('#memo').fill('   ')
    assert(await $('[data-act="save"]').isDisabled())
    await p.keyboard.press('Enter')
    assert.equal(run('head'), 4)
    await $('#memo').fill('这里直接删掉。')
    await p.keyboard.press('Meta+Enter')
    await p.waitForFunction(() => snap.rev === 5 && !saving)
    const fresh = run('annotations', { status: 'open' }).annotations[0]
    assert.deepEqual(fresh.shapes, [])
    assert(!('tipsPx' in fresh))
    assert.equal(digest(fresh.images.original), digest(fresh.images.marked))
    assert.equal(await $('.pin.today').count(), 1)
    assert.equal(await $('.pin.remaining').count(), 4)
    await shot('text')
    await click('tab:proof')
    await $('.captionInput').first().waitFor()
    assert.equal(await $('.captionInput').count(), 5)
    assert.equal(await $('.captionInput').first().inputValue(), '新版值得吗。')
    assert.equal(await b('captionImport').count(), 0)
    const row = (i) => $('.captionInput').nth(i)
    await row(0).fill('中间稿')
    await row(0).fill('最终稿')
    assert.equal(await $('#captionText').textContent(), '最终稿')
    await click('captionPlay')
    await p.waitForFunction(() => document.querySelector('.cue.active input')?.dataset.index === '1')
    assert(await $('#captionText').isHidden())
    assert(!(await $('.captionFrame video').evaluate((v) => v.muted)))
    await click('captionPlay')
    assert.equal(await $('#captionText').textContent(), '这是第二句。')
    await row(2).click()
    assert.equal(await p.evaluate(() => frame), 50)
    await click('captionPrev')
    assert.equal(await $('#captionText').textContent(), '这是第二句。')
    await click('captionNext')
    await row(2).fill('给自己留一点时间。')
    await shot('caption')
    await click('tab:desk')
    await ready()
    await click('pick:A')
    await match('A')
    assert.equal(await $('[data-act=accept]').count(), 1)
    assert.equal(await $('[data-act=align]').count(), 0)
    assert.equal(await $('.reviewDetail [data-act=accept]').count(), 1)
    await shot('desk')
    await click('contrast')
    await $('#split').waitFor()
    await shot('compare')
    await $('#contrastMode').click()
    assert(await $('#compareArea').isVisible())
    assert(await $('#content .pair').isHidden())
    await $('#split').fill('70')
    assert.equal(await $('#line').evaluate((el) => el.style.left), '70%')
    await click('close')
    for (const [width, height] of [
      [1280, 800],
      [1040, 690],
    ]) {
      await app.evaluate(
        ({ BrowserWindow }, dims) => BrowserWindow.getAllWindows()[0].setSize(...dims),
        [width, height],
      )
      await p.waitForTimeout(200)
      const metrics = await p.evaluate(() => {
        const m = document.querySelector('#main')
        return [
          m.scrollHeight,
          m.clientHeight,
          ...['.proofThumb', '#frame', '.reviewInfo', '[data-act=reject]', '[data-act=accept]'].map((k) => {
            const b = document.querySelector(k).getBoundingClientRect()
            return b.height > 26 && b.bottom <= innerHeight
          }),
        ]
      })
      console.log('layout', metrics)
      assert(metrics[0] <= metrics[1] + 1 && metrics.slice(2).every(Boolean))
    }
    await shot('narrow')
    await click('add')
    await $('#memo').fill('音效降低一点。')
    await p.keyboard.press('Enter')
    await p.waitForFunction(() => !saving && snap.rev === 6)
    await click('pick:A')
    await match('A')
    const plus = run('annotations').annotations.find((n) => n.text === '音效降低一点。')
    assert(plus && plus.originRound === 2 && plus.frame === 18)
    assert.notEqual(digest(plus.images.original), digest(imagesPath('A')))
    await b('accept').dblclick()
    await match('B')
    assert.equal(run('annotations').counts.resolved, 1)
    await click('reject')
    await $('#reason').fill('保留原句，不要替换字幕。')
    await click('confirmBack')
    await p.waitForFunction(() => current.state === 'back' && !committing)
    assert.equal(await p.evaluate(() => sel), 'B')
    await $('.note[data-act="pick:C"]').click()
    await match('C')
    await p.waitForTimeout(550)
    await click('accept')
    await p.waitForFunction(() => !committing && snap.rev === 9)
    assert.equal(run('annotations').counts.resolved, 2)
    await $('.note[data-act="pick:D"]').click()
    await match('D')
    assert.equal(await $('[data-act=accept]').count(), 1)
    assert((await $('#editor').innerText()).includes('确认解决'))
    await p.waitForTimeout(460)
    await click('accept')
    await p.waitForFunction(() => !committing && snap.rev === 10)
    const result = run('annotations', { id: 'D' }).annotations[0]
    assert.equal(result.status, 'resolved')
    assert.equal(result.locatedBy, null)
    assert.match(result.resolution.basis, /不要求定位/)
    assert.equal(await $('.pin.remaining').count(), 1)
    await click('filter:all')
    assert.equal(await $('.note:has(.sok)').count(), 3)
    await $('.note[data-act="pick:D"]').click()
    await click('reopen')
    await p.waitForFunction(() => !committing && current?.state === 'review')
    assert.equal(await $('.pin.today').count(), 2)
    assert.equal(await $('.pin.remaining').count(), 2)
    assert.equal(await $('.pin.done').count(), 0)
    assert.equal(await $('.note:has(.sok)').count(), 2)
    await click('filter:all')
    await click('send')
    await $('.conflict').first().waitFor()
    await shot('conflict')
    assert.equal(await $('#prompt').count(), 0)
    await $('.conflict').first().locator('input[value=custom]').check()
    await $('.conflict textarea').first().fill('字幕改为「这值得吗？」并保留这个镜头。')
    await click('resolveBundle')
    await $('#prompt').waitFor({ state: 'attached' })
    assert(await $('#prompt').isHidden())
    await shot('bundle')
    const manifest = JSON.parse(
      fs.readFileSync((await $('#prompt').inputValue()).match(/「(.*?)」/)[1], 'utf8'),
    )
    assert(!JSON.stringify(manifest).includes('中间稿'))
    assert(manifest.tasks.some((t) => t.category === 'return'))
    assert(manifest.tasks.some((t) => t.category === 'note' && t.instruction === '音效降低一点。'))
    assert(manifest.tasks.some((t) => t.category === 'merged'))
    assert(manifest.subtitles[0].after.includes('给自己留一点时间。'))
    assert(!manifest.annotations.some((n) => ['A', 'C', 'D'].includes(n.id)))
    await click('submitted')
    await p.waitForFunction(() => !modal.open && !committing)
    await click('tab:proof')
    await click('send')
    await p.waitForFunction(() => document.querySelector('#content').textContent.includes('没有待交给'))
    assert.deepEqual(errors, [])
    console.log('latest desktop PASS')
    function imagesPath(id) {
      return run('annotations', { id }).annotations[0].images.original
    }
  } catch (e) {
    console.log(e)
    await shot('error')
    console.log((await $('body').innerText()).slice(-680))
    await p.evaluate(() => {
      dirty = false
      window.confirm = () => true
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
