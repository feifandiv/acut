const path = require('node:path')
const { promisify } = require('node:util')
const execute = promisify(require('node:child_process').execFile)
const { Client } = require('@modelcontextprotocol/sdk/client/index.js')
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js')
const { version, tools } = require('../engine/external.cjs')
const quote = (v) => "'" + v.replaceAll("'", "'\\''") + "'"

function connectionInfo(command, root, file) {
  const cli = path.join(root, 'cli.cjs')
  const config = { command, args: [path.join(root, 'mcp.cjs')], env: { ELECTRON_RUN_AS_NODE: '1' } }
  return {
    cli,
    config,
    examples: {
      cli: ['ELECTRON_RUN_AS_NODE=1', quote(command), quote(cli), file ? quote(file) + ' head' : 'help'].join(
        ' ',
      ),
      mcp: JSON.stringify({ mcpServers: { acut: config } }, null, 2),
    },
  }
}
async function probe(command, root, file) {
  const { cli, config, examples } = connectionInfo(command, root, file)
  const result = { examples }
  try {
    const { stdout } = await execute(command, [cli, '--version'], {
      env: { ...process.env, ...config.env },
      timeout: 6000,
    })
    if (stdout.trim() !== version) throw Error('版本不符')
    result.cli = { ok: true }
  } catch (e) {
    result.cli = { error: e.message }
  }
  const client = new Client({ name: 'acut-settings', version })
  try {
    const transport = new StdioClientTransport({ ...config, stderr: 'ignore' })
    await client.connect(transport, { timeout: 6000 })
    const listed = await client.listTools({}, { timeout: 6000 })
    if (
      client.getServerVersion()?.version !== version ||
      !tools.every((t) => listed.tools.some((x) => x.name === t.name))
    )
      throw Error('版本或工具清单不符')
    result.mcp = { ok: true, count: listed.tools.length }
  } catch (e) {
    result.mcp = { error: e.message }
  } finally {
    await client.close().catch(() => {})
  }
  return result
}
module.exports = { connectionInfo, probe }
