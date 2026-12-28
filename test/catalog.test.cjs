const { test } = require('node:test'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict')
const { execFileSync, execFile } = require('node:child_process'),
  run = require('node:util').promisify(execFile)
const { ffmpeg, digest } = require('../engine/media.cjs'),
  catalog = require('../engine/catalog.cjs'),
  { dispatch } = require('../cli.cjs')
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js')
const bundle = process.env.ACUT_BUNDLE,
  root = bundle ? path.join(bundle, 'Contents/Resources/app') : path.resolve(__dirname, '..')
const app = bundle ? path.join(bundle, 'Contents/MacOS/Acut') : process.execPath
test('独立交审，五条并发，同名、重试、升级、缺失与重新定位，CLI 和 MCP 共用目录', async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acut-交审-')))
  process.env.ACUT_HOME = home
  const env = { ACUT_HOME: home, ELECTRON_RUN_AS_NODE: '1' }
  const name = path.join(home, '相同名称.acut')
  const send = async (q) =>
    JSON.parse(
      (
        await run(app, [path.join(root, 'cli.cjs'), name, 'submit_review', JSON.stringify(q)], {
          env: { ...process.env, ...env },
        })
      ).stdout,
    )
  const clip = (i) => path.join(home, '示例 ' + i + '.mp4')
  const client = new Client({ name: 'review', version: '1.0.1' })
  t.after(async () => {
    await client.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  for (let i = 0; i < 6; i++)
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x22222' + i + ':s=320x180:r=25:d=1',
      '-c:v',
      'libx264',
      clip(i),
    ])
  const jobs = Array.from({ length: 5 }, (_, i) => ({ movie: clip(i), name: '同名', requestId: 'job' + i }))
  await assert.rejects(send({ ...jobs[0], movie: clip(9) }))
  assert.equal(catalog.projects().length, 0)
  const result = await Promise.all(jobs.map(send))
  assert.equal(new Set(result.map((r) => r.name)).size, 5)
  assert.equal(new Set(result.map((r) => r.project)).size, 5)
  const listing = catalog.projects()
  assert.equal(listing.length, 5)
  assert(listing.every((r) => r.round === 1 && r.rev === 1 && !r.solved))
  const [one] = result
  assert.equal((await send(jobs[0])).project, one.project)
  await assert.rejects(send({ ...jobs[0], name: '不同' }))
  assert.equal(catalog.projects().length, 5)
  const mark = { op: 'annotate', id: 'abc', text: '核对原片', frame: 5, shapes: [] }
  const before = dispatch(one.project, { action: 'apply', base: 1, ops: [mark] }, 'human')
  const args = { project: one.project, base: before.rev, movie: clip(5), requestId: 'update' }
  await client.connect(
    new StdioClientTransport({ command: app, args: [path.join(root, 'mcp.cjs')], env, stderr: 'ignore' }),
  )
  const mcp = async (params) => {
    const r = await client.callTool({ name: 'acut_submit_review', arguments: params })
    assert(!r.isError, r.content[0].text)
    return JSON.parse(r.content[0].text)
  }
  const update = await mcp(args)
  assert.equal(update.round, 2)
  assert.equal(update.rev, 3)
  assert.equal((await mcp(args)).reused, true)
  const snapshot = dispatch(one.project, { action: 'show' })
  assert.equal(snapshot.state.annotations.abc.originFrame, 5)
  assert.equal(snapshot.state.annotations.abc.status, 'review')
  assert.equal(catalog.projects().length, 5)
  assert.equal(catalog.history(one.project).length, 3)
  const newPath = path.join(home, '移动.acut'),
    sha = digest(one.project)
  fs.renameSync(one.project, newPath)
  assert(catalog.projects().find((r) => r.file === one.project).unavailable)
  assert.throws(() => catalog.register(result[1].project, one.project), /不匹配/)
  catalog.register(newPath, one.project)
  assert.equal(catalog.projects().length, 5)
  assert.equal(digest(newPath), sha)
  assert.equal((await send(jobs[0])).project, newPath)
  fs.renameSync(clip(5), clip(9))
  assert.equal(catalog.projects().find((r) => r.file === newPath).missing[0], clip(5))
})
