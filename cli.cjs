#!/usr/bin/env node
const path = require('node:path'),
  fs = require('node:fs')
const { run } = require('./engine/core.cjs')
function dispatch(file, q, author, notify) {
  if (q.action === 'submit_review') return require('./engine/catalog.cjs').submit(file, q)
  if (author === 'human' && q.action === 'projectList') return require('./engine/catalog.cjs').projects()
  if (author === 'human' && q.action === 'discoverReviews') return require('./engine/catalog.cjs').discover(q.root)
  if (author === 'human' && q.action === 'relocateReviews') return require('./engine/catalog.cjs').relocate(q.items, q.manual)
  if (author === 'human' && q.action === 'recoverCopy')
    return require('./engine/catalog.cjs').recover(file, q.rev, q.destination)
  if (author === 'human' && q.action === 'projectHistory') return require('./engine/catalog.cjs').rounds(file)

  if (
    author === 'human' &&
    [
      'reviewStart',
      'reviewWarm',
      'reviewPrepare',
      'reviewFrame',
      'reviewList',
      'reviewSubtitles',
      'reviewImage',
      'reviewBatch',
    ].includes(q.action)
  )
    return require('./engine/review.cjs').request(file, q, notify)
  if (['preview', 'draft', 'export'].includes(q.action))
    return require('./engine/render.cjs').render(file, q, notify)
  if (['pause', 'jobs'].includes(q.action)) return require('./engine/render.cjs').job(file, q)
  return run(file, q, author)
}

if (require.main === module) {
  const [file, action, input, ...rest] = process.argv.slice(2)
  try {
    const { version, tools, parse } = require('./engine/external.cjs')
    if (process.argv.slice(2).includes('--human')) throw Error('人工确认仅限桌面端，请用 propose 提交申请')
    if (file === '--version') console.log(version)
    else if (!file || file === 'help' || file === '--help') {
      console.log(
        JSON.stringify(
          {
            version,
            call: 'node cli.cjs /absolute/project.acut action [JSON | @file.json | -]',
            instructions: 'CLI 命令名去掉 acut_ 前缀。project 由首个路径参数提供。人工决定仅可申请。',
            tools: action ? tools.filter((t) => t.name === 'acut_' + action) : tools,
          },
          null,
          2,
        ),
      )
    } else {
      if (!action || rest.length) throw Error('请运行 help 查询调用格式')
      const raw =
        input === '-'
          ? fs.readFileSync(0, 'utf8')
          : input?.startsWith('@')
            ? fs.readFileSync(input.slice(1), 'utf8')
            : input || '{}'
      const args = JSON.parse(raw)
      if (!args || typeof args !== 'object' || Array.isArray(args) || Object.hasOwn(args, 'project'))
        throw Error('请使用 JSON 对象，工程路径单独提供')
      const request = parse(action, { ...args, project: path.resolve(file) })
      console.log(
        JSON.stringify(dispatch(request.file, request.q, 'AI', (j) => console.error(JSON.stringify(j)))),
      )
    }
  } catch (e) {
    console.error(JSON.stringify({ error: e.message, action }))
    process.exitCode = 1
  }
}
module.exports = { dispatch }
