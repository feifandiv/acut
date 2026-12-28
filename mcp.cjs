#!/usr/bin/env node
const path = require('node:path')
const { Worker } = require('node:worker_threads')
const { Server } = require('@modelcontextprotocol/sdk/server/index.js')
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js')
const { ListToolsRequestSchema, CallToolRequestSchema } = require('@modelcontextprotocol/sdk/types.js')
const { tools, parse, version } = require('./engine/external.cjs')
const server = new Server({ name: 'acut', version }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  try {
    if (!params.name.startsWith('acut_')) throw Error('未知工具')
    const { file, q } = parse(params.name.replace(/^acut_/, ''), params.arguments)
    const value = await new Promise((resolve, reject) => {
      const w = new Worker(path.join(__dirname, 'desktop/worker.cjs'), { workerData: { file, q } })
      w.on('message', (m) => {
        if (m.error) reject(Error(m.error))
        else if (!m.update) resolve(m.value)
      })
      w.on('error', reject)
      w.on('exit', (code) => {
        if (code) reject(Error('任务中止 ' + code))
      })
    })
    return { content: [{ type: 'text', text: JSON.stringify(value) }] }
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: params.name + ' · ' + e.message }] }
  }
})
server.connect(new StdioServerTransport()).catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
