const {
  workerData: { file, q, desktop },
  parentPort,
} = require('node:worker_threads')
async function main() {
  try {
    const { dispatch } = require('../cli.cjs')
    const value = await dispatch(file, q, desktop ? 'human' : 'AI', (update) =>
      parentPort.postMessage({ update }),
    )
    parentPort.postMessage({ value })
  } catch (e) {
    parentPort.postMessage({ error: e.message })
  }
}
main()
