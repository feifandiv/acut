const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')
const { fileURLToPath } = require('node:url')
const cache = require('../engine/cache.cjs')
let viewed,
  active = []
function observe(file, value, current) {
  if (viewed !== current) active = []
  if (!file || file !== current || !value?.url?.startsWith?.('file:')) return
  viewed = current
  active = [
    ...new Set([...active, ...[value.url, value.strip].filter(Boolean).map((url) => fileURLToPath(url))]),
  ]
}
if (!isMainThread && workerData?.maintenance) {
  parentPort.postMessage(cache.maintenance(workerData.maintenance))
}
function run(maintenance) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { maintenance } })
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', (code) => {
      if (code) reject(Error('缓存检查中断，请重试'))
    })
  })
}
function install({ app, ipcMain, dialog, getWindow, getCurrent }) {
  let running = Promise.resolve()
  const enqueue = (fn) => {
    const task = running.then(fn)
    running = task.catch(() => {})
    return task
  }
  const cards = new Map()
  function forDisplay(data) {
    cards.clear()
    const previews = []
    for (const item of data.previews) {
      if (!item.count || !item.bytes || item.error) continue
      const id = require('node:crypto').randomUUID()
      cards.set(id, item)
      previews.push({ id, name: item.name, bytes: item.bytes })
    }
    return { ...data, previews }
  }
  const maintain = (mode, item) => {
    const current = getCurrent()
    return run({
      mode,
      project: item?.project,
      expectedDir: item?.dir,
      expectedIdentity: item?.identity,
      current,
      active: viewed === current ? active : [],
    })
  }
  const expire = () =>
    enqueue(() => maintain('expire')).catch(() => console.warn('自动清理未完成，已跳过本次检查。'))
  expire()
  const timer = setInterval(expire, 24 * 60 * 60 * 1000)
  timer.unref()
  app.once('before-quit', () => clearInterval(timer))
  ipcMain.handle('cache', (_, action, options = {}) => {
    if (action === 'thumbnail') return cache.thumbnail(cards.get(options.id)?.sample)
    return enqueue(async () => {
      if (action === 'days') {
        cache.setDays(options.days)
        if (options.days) return forDisplay(await maintain('expire'))
      } else if (action === 'choose') {
        const chosen = await dialog.showOpenDialog(getWindow(), {
          title: '选择共享播放缓存的保存位置',
          message: '只在所选位置创建 Acut-Playback 专用子目录。原缓存不搬移、不删除。',
          properties: ['openDirectory', 'createDirectory'],
        })
        if (chosen.canceled) return null
        cache.selectFolder(chosen.filePaths[0])
      } else if (action === 'reset') cache.selectFolder(null)
      else if (action === 'clear') {
        const item = cards.get(options.id)
        if (!item) throw Error('请刷新后再选择要清理的片子')
        const result = await dialog.showMessageBox(getWindow(), {
          type: 'question',
          message: `清理《${item.name}》的预览缓存？`,
          detail: '只影响下次打开速度，不会删除批注、成片和原视频。',
          buttons: ['取消', '确认清理'],
          cancelId: 0,
          defaultId: 0,
        })
        if (result.response !== 1) return null
        return forDisplay(await maintain('clear', item))
      } else if (action !== 'list') throw Error('未知缓存操作')
      return forDisplay(await maintain('list'))
    })
  })
}
module.exports = { install, observe }
