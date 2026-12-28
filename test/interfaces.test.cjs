const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const cp = require('node:child_process')
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js')
const { connectionInfo } = require('../desktop/connections.cjs')
const { version } = require('../package.json')
const { dispatch } = require('../cli.cjs')
const { ffmpeg, probe } = require('../engine/media.cjs')
const bundle = process.env.ACUT_BUNDLE
const root = bundle ? path.join(bundle, 'Contents/Resources/app') : path.resolve(__dirname, '..')
const command = bundle ? path.join(bundle, 'Contents/MacOS/Acut') : process.execPath

test('本机 CLI 与 stdio MCP 双向读写、版本、权限、预览和正式导出', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acut agent's "))
  process.env.ACUT_HOME = tmp
  const project = path.join(tmp, '测试工程.acut')
  const info = connectionInfo(command, root, project)
  const client = new Client({ name: 'acut-test', version })
  t.after(async () => {
    await client.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })
  await client.connect(
    new StdioClientTransport({
      ...JSON.parse(info.examples.mcp).mcpServers.acut,
      env: { ...info.config.env, ACUT_HOME: tmp },
      stderr: 'ignore',
    }),
  )
  assert.equal(client.getServerVersion().version, version)
  const listed = await client.listTools()
  const run = (...a) =>
    cp.spawnSync(command, [info.cli, ...a], {
      encoding: 'utf8',
      env: { ...process.env, ...info.config.env },
      timeout: 20000,
    })
  const cli = (name, params = {}) => {
    const r = run(project, name, JSON.stringify(params))
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  const call = async (action, args = {}, failure) => {
    const r = await client.callTool({ name: 'acut_' + action, arguments: { project, ...args } })
    if (failure) {
      assert.ok(r.isError)
      assert.match(r.content[0].text, failure)
      return
    }
    assert.ok(!r.isError, r.content[0].text.slice(0, 300))
    return JSON.parse(r.content[0].text)
  }
  assert.equal(run('--version').stdout.trim(), version)
  assert.equal(listed.tools.length, 16)
  assert.deepEqual(listed.tools, JSON.parse(run('help').stdout).tools)
  assert.equal(cli('create').rev, 1)
  assert.equal(cp.execSync(info.examples.cli, { encoding: 'utf8' }).trim(), '1')
  assert.equal(await call('head'), 1)
  assert.notEqual(run(project, 'show', '--human').status, 0)
  const asset = path.join(tmp, '口播.mp4')
  cp.execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:size=320x180:rate=25:duration=1',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=500:duration=1',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    asset,
  ])
  const sub = { op: 'add', id: 's', data: { track: 'sub', text: '留白', start: 0, end: 25 } }
  const first = await call('apply', {
    base: 1,
    ops: [
      { op: 'asset', id: 'src', file: asset },
      { op: 'add', id: 'a', data: { track: 'main', asset: 'src', start: 0, end: 25 } },
      { op: 'script', text: '留白' },
      sub,
      { op: 'component', spec: require('../examples/chapter.json') },
    ],
  })
  assert.equal(first.rev, 2)
  assert.equal(cli('select', { id: 's' }).clip.text, '留白')
  const bad = { op: 'edit', id: 's', data: { text: '修改' } }
  await call('apply', { base: 1, ops: [bad] }, /版本已更新/)
  await call('apply', { base: 2, ops: [bad, { op: 'delete', id: 'missing' }] }, /删除/)
  await call('apply', { base: 2, ops: [bad], author: 'human' }, /参数错误/)
  const lock = { op: 'lock', id: 's' }
  for (const op of ['lock', 'unlock', 'accept', 'reject', 'waive', 'bind'])
    await call('apply', { base: 2, ops: [{ op, id: 's' }] }, /参数错误/)
  assert.equal(cli('head'), 2)
  assert.equal((await call('select', { id: 's' })).clip.text, '留白')
  const output = path.join(tmp, '输出.mp4')
  cli('apply', { base: 2, ops: [bad] })
  assert.ok((await call('check')).blocked)
  await call('export', { output }, /拦截/)
  assert.ok(!fs.existsSync(output))
  assert.equal((await call('undo', { base: 3 })).rev, 4)
  assert.equal(cli('redo', { base: 4 }).rev, 5)
  assert.equal(cli('undo', { base: 5 }).rev, 6)
  assert.equal((await call('check')).blocked, 0)
  const preview = await call('preview', { frame: 0 })
  assert.equal(probe(preview.path).width, 768)
  assert.ok(cli('preview', { frame: 0 }).reused)
  assert.equal((await call('export', { output, rev: 6 })).media.width, 1920)
  assert.equal(cli('export', { output: path.join(tmp, '命令行.mp4'), rev: 6 }).media.duration, 1)
  assert.ok((await call('jobs')).length >= 2)
  const req = await call('propose', { base: 6, note: '保护已校对字幕', request: lock })
  assert.ok(req.state.offers.r7)
  assert.deepEqual(req.state.locks, {})
  const human = (ops) => dispatch(project, { action: 'apply', base: cli('head'), ops }, 'human')
  human([{ op: 'accept', id: 'r7' }])
  await call('undo', { base: 8 }, /人工/)
  const candidate = await call('apply', { base: 8, ops: [bad] })
  assert.ok(candidate.state.offers.r9)
  assert.equal(cli('select', { id: 's' }).clip.text, '留白')
  const unlock = cli('propose', { base: 9, note: '申请解锁', request: { op: 'unlock', id: 's' } })
  assert.ok(unlock.state.locks.s)
  human([{ op: 'edit', id: 's', data: { text: '再校对' } }])
  assert.throws(() => human([{ op: 'accept', id: 'r10' }]), /已过期/)
  assert.equal((await call('show')).state.clips.s.text, '再校对')
  const marked = human([
    {
      op: 'annotate',
      id: 'n',
      frame: 5,
      text: '偏低\n上移',
      shapes: [
        {
          kind: 'arrow',
          points: [
            [0.5, 0.8],
            [0.5, 0.6],
          ],
        },
      ],
    },
  ])
  assert.deepEqual(cli('annotations'), await call('annotations'))
  assert.equal(cli('annotations').annotations[0].text, '偏低\n上移')
  await call(
    'apply',
    { base: marked.rev, ops: [{ op: 'noteStatus', id: 'n', status: 'resolved' }] },
    /参数错误/,
  )
  await call('apply', { base: marked.rev, ops: [{ op: 'edit', id: 'a', data: { lane: 2 } }] }, /只允许/)
  const response = await call('apply', {
    base: marked.rev,
    ops: [{ op: 'respond', id: 'n', frame: 7, response: '请核对' }],
  })
  assert.equal(response.state.annotations.n.status, 'review')
  assert.equal(cli('annotations').annotations[0].originFrame, 5)
  assert.equal(cli('annotations', { rev: marked.rev }).annotations[0].frame, 5)
  assert.equal(cli('annotations').annotations[0].frame, 7)
  const request = { op: 'format', ratio: '9:16', fps: 30, confirmFrom: 25 }
  await call('apply', { base: response.rev, ops: [request] }, /参数错误/)
  const proposed = await call('propose', { base: response.rev, note: '改为竖版 30 fps', request })
  assert.equal(cli('show').state.fps, 25)
  human([{ op: 'accept', id: 'r' + proposed.rev }])
  assert.equal((await call('show')).state.canvas.width, 1080)
  assert.equal(cli('annotations').fps, 30)
  assert.equal(cli('annotations').annotations[0].frame, 8)
})
