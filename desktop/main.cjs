const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron')
const path = require('node:path'),
  fs = require('node:fs'),
  { Worker } = require('node:worker_threads')
const catalog = require('../engine/catalog.cjs')
const cacheService = require('./cache-ipc.cjs')
const links = require('./public-links.cjs')
const published = app.isPackaged ? require('../package.json').publicRepository === true : process.env.ACUT_PUBLIC === '1'
ipcMain.handle('publicLinks', () => ({ published }))
ipcMain.handle('openLink', (event, key) => {
  if (event.sender !== win?.webContents || event.senderFrame !== event.sender.mainFrame) throw Error('请从主窗口打开')
  return shell.openExternal(links.url(key, published))
})
let pinned = null
const registered = new Set()
const candidates = new Map()
ipcMain.handle('discoverReviews', async (e, pick) => {
  let root
  if (pick) {
    const choice = await dialog.showOpenDialog(win, {
      title: '选择搬迁后的作品或归档文件夹',
      properties: ['openDirectory'],
      message: '仅查找文件夹内的 Acut 审片记录，核对后再批量确认。',
    })
    if (choice.canceled) return null
    root = choice.filePaths[0]
  }
  const rows = await workerCall(e, null, { action: 'discoverReviews', root })
  for (const row of rows) candidates.set(JSON.stringify([row.previous, row.file]), row)
  return rows
})
async function reconnect(e, items, manual = false) {
  const count = await workerCall(e, null, { action: 'relocateReviews', items, manual })
  const recent = fs.existsSync(prefs) && fs.readFileSync(prefs, 'utf8')
  for (const { previous, file } of items) {
    registered.delete(previous)
    registered.add(file)
    if (recent === previous) fs.writeFileSync(prefs, file)
  }
  candidates.clear()
  return count
}
ipcMain.handle('relocateReviews', (e, items) =>
  reconnect(
    e,
    items.map((item) => {
      const row = candidates.get(JSON.stringify([item.previous, item.file]))
      if (
        !row ||
        !registered.has(item.previous) ||
        row.identity !== item.identity ||
        row.rev !== item.rev ||
        row.checkpoint !== item.checkpoint
      )
        throw Error('匹配结果已更新，请重新查找')
      return row
    }),
  ),
)
ipcMain.handle('approval', (_, file) => {
  if (!file || current !== file || pinned) return null
  return catalog.approval(file)
})
ipcMain.handle('projects', async (e, action, file, rev) => {
  if (action === 'list') {
    const rows = await workerCall(e, null, { action: 'projectList' })
    registered.clear()
    for (const row of rows) registered.add(row.file)
    preheat(e, rows)
    return rows
  }
  if (action === 'decision' && pinned) throw Error('历史修订只读')
  if (!registered.has(file) && !(action === 'decision' && current && file === current))
    throw Error('请刷新审片记录列表')
  if (action === 'decision') return catalog.decide(file, rev)
  if (action === 'history') return workerCall(e, file, { action: 'projectHistory' })
  if (action === 'open') {
    if (rev != null && (!Number.isSafeInteger(rev) || rev < 1)) throw Error('版本无效')
    return openProject(file, rev)
  }
  if (action === 'recover') {
    const r = await dialog.showSaveDialog(win, {
      title: '从修订恢复为新审片记录',
      defaultPath: file.slice(0, -5) + '-修订' + rev + '副本.acut',
      filters: [{ name: 'Acut 审片记录', extensions: ['acut'] }],
    })
    if (!r.canceled) return workerCall(e, file, { action: 'recoverCopy', rev, destination: r.filePath })
    return
  }
  if (action === 'locate') {
    const d = await dialog.showOpenDialog(win, {
      title: '选择审片记录',
      message: '请选择原来的审片记录文件，不是视频。原地址：' + file,
      properties: ['openFile'],
      filters: [{ name: 'Acut 审片记录', extensions: ['acut'] }],
    })
    if (!d.canceled) await reconnect(e, [{ previous: file, file: d.filePaths[0] }], true)
  }
  if (action === 'reconnect') {
    const row = catalog.summary(file)
    if (!row.missing.length) return
    const d = await dialog.showOpenDialog(win, {
      title: '重新定位 · ' + path.basename(row.missing[0]),
      properties: ['openFile'],
    })
    if (d.canceled) return
    const data = await workerCall(e, file, { action: 'show' })
    const a = Object.values(data.state.assets).find((a) => a.file === row.missing[0])
    if (!a) throw Error('请刷新列表')
    await workerCall(e, file, {
      action: 'apply',
      base: data.rev,
      note: '重连同一素材',
      ops: [{ op: 'asset', id: a.id, file: d.filePaths[0], relink: true }],
    })
  }
})
const savedReports = new Set()
ipcMain.handle('revealReport', async (_, file) => {
  if (!savedReports.has(file) || !(await fs.promises.lstat(file).catch(() => null))?.isFile())
    throw Error('报告已移动或不可用，请检查保存位置')
  shell.showItemInFolder(file)
})
ipcMain.handle('report', async (_, file, html) => {
  if (current !== file || typeof html !== 'string' || !html.startsWith('<!doctype html>'))
    throw Error('请重新打开审片记录')
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(
      path.dirname(file),
      catalog.summary(file).name.replace(/[\/:]/g, '_').slice(0, 72) + '-审片报告.html',
    ),
    filters: [{ name: '审片报告', extensions: ['html'] }],
  })
  if (r.canceled) return false
  if (!/\.html$/i.test(r.filePath)) throw Error('请使用 .html 扩展名')
  const folder = await fs.promises.realpath(path.dirname(r.filePath))
  if (/\.app(?:\/|$)/i.test(folder)) throw Error('请把报告保存在应用程序外的文件夹中')
  await fs.promises.writeFile(r.filePath, html, { flag: 'wx', mode: 0o600 }).catch((e) => {
    throw e.code === 'EEXIST' ? Error('已有同名报告，请另取名称') : e
  })
  savedReports.add(r.filePath)
  return r.filePath
})
ipcMain.handle('movie', async (event, file, rev) => {
  if (file !== current) throw Error('审片记录已经切换')
  if (rev && pinned) throw Error('历史修订只读')
  const res = await dialog.showOpenDialog(win, {
    title: rev ? '导入修改后的成片' : '导入成片',
    properties: ['openFile'],
    filters: [{ name: '视频', extensions: ['mp4', 'm4v', 'mov', 'mkv', 'webm'] }],
  })
  if (res.canceled) return
  const movie = res.filePaths[0]
  if (rev) {
    await workerCall(event, file, { action: 'reviewReplace', base: rev, movie, note: '导入新版成片' })
    return file
  }
  const dir = path.join(process.env.ACUT_HOME, 'Reviews')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const name = path.parse(movie).name.slice(0, 65)
  const target = path.join(dir, name + '-' + require('node:crypto').randomUUID() + '.acut')
  await workerCall(event, target, { action: 'create', name, movie })
  return openProject(target)
})
ipcMain.handle('agentCommand', (_, file) => {
  if (current !== file) throw Error('审片记录已切换')
  return require('./connections.cjs')
    .connectionInfo(process.execPath, app.getAppPath(), file)
    .examples.cli.replace(/ head$/, ' annotations')
})
let queuedFile
ipcMain.handle('acceptOpen', (_, file) => {
  if (!queuedFile || file !== queuedFile) throw Error('审片记录已切换')
  queuedFile = null
  return openProject(file)
})
let win,
  current = process.argv.find((a) => a.endsWith('.acut')),
  prefs
function openProject(file, rev = null) {
  catalog.register(path.resolve(file))
  pinned = rev
  current = path.resolve(file)
  fs.writeFileSync(prefs, current)
  if (!process.argv.some((a) => a.startsWith('--user-data-dir='))) app.addRecentDocument(current)
  return current
}
app.on('open-file', (e, file) => {
  e.preventDefault()
  if (!file.endsWith('.acut')) return
  if (!win) current = file
  if (win) {
    const previous = current
    if (win.webContents.isLoading()) return
    if (
      previous !== file &&
      dialog.showMessageBoxSync(win, {
        message: '打开另一个审片记录？请先保存当前编辑。',
        buttons: ['取消', '打开'],
        cancelId: 0,
        defaultId: 0,
      }) !== 1
    )
      return
    if (previous === file && !pinned) {
      win.focus()
      return
    }
    queuedFile = file
    win.webContents.send('switch-project', file)
  }
})
function start() {
  win = new BrowserWindow({
    title: 'Acut',
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 690,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 16 },
    backgroundColor: '#131211',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  const { nativeTheme } = require('electron')
  function applyAppearance() {
    if (win && !win.isDestroyed()) {
      win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#10100f' : '#f5f4f1')
      win.webContents.send('appearance-update', nativeTheme.themeSource, nativeTheme.shouldUseDarkColors)
    }
  }
  nativeTheme.on('updated', applyAppearance)
  win.once('closed', () => nativeTheme.off('updated', applyAppearance))
  win.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      !input.alt &&
      (input.meta || input.control) &&
      input.key.toLowerCase() === 'z' &&
      !input.isComposing
    ) {
      event.preventDefault()
      win.webContents.send('review-key', !!input.shift)
    }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.loadFile(path.join(__dirname, 'review.html'))
  win.on('closed', () => (win = null))
}
app.whenReady().then(() => {
  process.env.ACUT_HOME = process.env.ACUT_HOME || app.getPath('userData')
  const services = { app, ipcMain, dialog, getWindow: () => win, getCurrent: () => current }
  cacheService.install(services)
  require('./feedback-ipc.cjs').install(services)
  prefs = path.join(app.getPath('userData'), 'recent')
  if (fs.existsSync(prefs)) catalog.remember(fs.readFileSync(prefs, 'utf8'))
  if (current) {
    catalog.remember(path.resolve(current))
    try {
      openProject(current)
    } catch {
      current = null
    }
  } else current = null
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  )
  start()
})
app.on('window-all-closed', () => app.quit())
ipcMain.handle('reviewImage', async (_, file, key, kind) => {
  if (current !== file || !/^[a-f0-9-]{36}$/.test(key) || !['original', 'marked'].includes(kind))
    throw Error('截图不可用')
  const dir = require('../engine/relocated-assets.cjs').frameDir(file, key)
  const data = await fs.promises.readFile(path.join(dir, kind + '.jpg'))
  return 'data:image/jpeg;base64,' + data.toString('base64')
})
ipcMain.handle('appearance', (_, mode) => {
  if (!['system', 'light', 'dark'].includes(mode)) throw Error('无效主题')
  const { nativeTheme } = require('electron')
  nativeTheme.themeSource = mode
  return nativeTheme.shouldUseDarkColors
})
ipcMain.handle('avatar', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '更换头像',
    properties: ['openFile'],
    filters: [{ name: '本机图片', extensions: ['png', 'jpeg', 'jpg', 'webp', 'heic', 'bmp', 'gif', 'tiff'] }],
  })
  if (r.canceled) return null
  const picture = require('electron').nativeImage.createFromPath(r.filePaths[0])
  if (picture.isEmpty()) throw Error('图片无法读取，请选择有效的 JPG 或 PNG。原头像已保留。')
  const { width, height } = picture.getSize(),
    n = Math.min(width, height)
  const thumbnail = picture
    .crop({ x: Math.floor((width - n) / 2), y: Math.floor((height - n) / 2), width: n, height: n })
    .resize({ width: 192, height: 192, quality: 'best' })
  if (thumbnail.isEmpty()) throw Error('裁剪失败，原头像已保留。')
  return thumbnail.toDataURL()
})
ipcMain.handle('version', () => app.getVersion())
ipcMain.handle('connections', () =>
  require('./connections.cjs').probe(process.execPath, app.getAppPath(), current),
)
ipcMain.handle('copy', (_, value) => require('electron').clipboard.writeText(value))
ipcMain.handle('pick', async (_, type) => {
  if (type === 'current') return current
  if (type === 'pinned') return pinned
  if (type === 'close') {
    current = null
    pinned = null
    return
  }
  if (type === 'open') {
    const pick = await dialog.showOpenDialog(win, {
      title: '从磁盘找回审片记录',
      properties: ['openFile'],
      filters: [{ name: 'Acut 审片记录', extensions: ['acut'] }],
    })
    if (!pick.canceled) return openProject(pick.filePaths[0])
  }
})
const tasks = new Map()
const waiting = new Map()
let warming = false
async function warm(e, file, q) {
  const key = JSON.stringify([file, q.rev, !!q.force])
  if (!tasks.has(key)) {
    const task = workerCall(e, file, { ...q, action: 'reviewWarm' }).finally(() => tasks.delete(key))
    tasks.set(key, task)
  }
  return tasks.get(key)
}
async function preheat(e, rows) {
  for (const row of rows)
    if (
      row.unread &&
      row.cut &&
      !row.unavailable &&
      !row.missing?.length &&
      !preheated.has(row.identity + ':' + row.submissionRev)
    )
      waiting.set(row.file, row)
  if (warming) return
  warming = true
  try {
    while (waiting.size) {
      const [file, row] = waiting.entries().next().value
      waiting.delete(file)
      const key = row.identity + ':' + row.submissionRev
      preheated.add(key)
      try {
        await warm(e, file, { rev: row.rev })
      } catch (err) {
        console.warn('交审预热未完成', err.message.slice(-120))
      }
    }
  } finally {
    warming = false
  }
}
const preheated = new Set()
const reads = new Set([
  'reviewStart',
  'reviewWarm',
  'head',
  'show',
  'reviewFrame',
  'reviewList',
  'reviewSubtitles',
  'reviewPrepare',
])
ipcMain.handle('call', async (e, file, q) => {
  if (!file || file !== current) throw Error('审片记录已经切换')
  if (q.action === 'opened' && !pinned) return catalog.opened(file, q.rev)
  if (pinned && !reads.has(q.action)) throw Error('历史修订只读')
  if (!reads.has(q.action) && !['apply', 'reviewBatch', 'reviewRestore'].includes(q.action))
    throw Error('不支持的审片操作')
  if (
    q.action === 'apply' &&
    !q.ops.every((op) => ['annotate', 'noteStatus', 'removeNote', 'reviewSubmit'].includes(op.op))
  )
    throw Error('仅支持批注操作')
  if (pinned && q.action !== 'head') q = { ...q, rev: pinned }
  if (q.action === 'reviewWarm') return warm(e, file, q)
  return workerCall(e, file, q)
})
function workerCall(e, file, q) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, 'worker.cjs'), { workerData: { file, q, desktop: true } })
    worker.on('message', (m) => {
      if (m.error) return reject(Error(m.error))
      if (m.update) {
        if (!e.sender.isDestroyed()) e.sender.send('progress', { ...m.update, project: file, rev: q.rev })
        return
      }
      cacheService.observe(file, m.value, current)
      resolve(m.value)
    })
    worker.once('error', reject)
    worker.once('exit', (code) => {
      if (code) reject(Error('任务中止 ' + code))
    })
  })
}
