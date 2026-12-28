const contact = require('./contact.cjs')
const MB = 1024 * 1024

function publicEndpoint(value) {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) return url
  } catch {}
  return null
}

// Build a fresh payload; never spread arbitrary renderer data, paths, names
// or client metadata into it. Re-encode screenshot pixels without EXIF.
function payload(form, environment, nativeImage) {
  const text = (key, max, required = true) => {
    const value = form[key]
    if (typeof value !== 'string' || (required && !value.trim()) || value.length > max)
      throw Error('请检查反馈内容和字数')
    return value.trim()
  }
  if (!['遇到问题', '功能建议'].includes(form?.type)) throw Error('请选择反馈类型')
  const data = {
    type: form.type,
    summary: text('summary', 120),
    description: text('description', 4000),
    contact: text('contact', 120, false),
    version: environment.version,
    macOS: environment.macOS,
  }
  if (!Array.isArray(form.images) || form.images.length > 9) throw Error('最多添加 9 张截图')
  let input = 0,
    output = 0
  data.images = form.images.map((image) => {
    if (
      typeof image !== 'string' ||
      image.length > 6 * MB ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)
    )
      throw Error('截图格式无效')
    const bytes = Buffer.from(image.split(',')[1], 'base64')
    input += bytes.length
    if (input > 12 * MB || bytes.length > 4 * MB) throw Error('截图过大，请删减后重试')
    const bitmap = nativeImage.createFromBuffer(bytes)
    const { width, height } = bitmap.getSize()
    if (bitmap.isEmpty() || !width || !height || Math.max(width, height) > 2560) throw Error('截图尺寸无效')
    const safe = bitmap.toJPEG(94)
    output += safe.length
    if (!safe.length || safe.length > 4 * MB || output > 12 * MB) throw Error('截图过大，请删减后重试')
    return 'data:image/jpeg;base64,' + safe.toString('base64')
  })
  return data
}

function service({ endpoint, environment, nativeImage, post = fetch }) {
  const url = publicEndpoint(endpoint)
  let active = false,
    attempts = []
  return async (action, options) => {
    if (action === 'info') {
      const { author, emails, qr } = contact
      return { author, emails, qr, ...environment, enabled: !!url }
    }
    if (action !== 'submit' || !url) throw Error('未配置反馈接收端')
    if (active) throw Error('正在提交，请稍候')
    const now = Date.now()
    attempts = attempts.filter((t) => t > now - 60000)
    if (attempts.length >= 4) throw Error('提交太频繁，请稍后再试')
    const key = options?.requestId
    if (typeof key !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(key))
      throw Error('反馈请求号无效')
    const body = JSON.stringify(payload(options, environment, nativeImage))
    active = true
    attempts.push(now)
    try {
      const response = await post(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        signal: AbortSignal.timeout(20000),
        redirect: 'error',
        credentials: 'omit',
        body,
      })
      if (![200, 201].includes(response.status)) throw Error()
      const chunks = []
      let size = 0
      for await (const chunk of response.body) {
        size += chunk.byteLength
        if (size > 4096) throw Error()
        chunks.push(chunk)
      }
      const { id } = JSON.parse(Buffer.concat(chunks).toString())
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw Error()
      return { id }
    } catch {
      throw Error('未收到有效反馈编号，请重试或改用邮箱、微信')
    } finally {
      active = false
    }
  }
}

function install({ app, ipcMain, getWindow }) {
  const handle = service({
    endpoint: contact.endpoint,
    environment: { version: app.getVersion(), macOS: process.getSystemVersion() },
    nativeImage: require('electron').nativeImage,
  })
  ipcMain.handle('feedback', (event, action, options) => {
    if (event.sender !== getWindow()?.webContents || event.senderFrame !== event.sender.mainFrame)
      throw Error('反馈窗口已关闭')
    return handle(action, options)
  })
}

module.exports = { install, service }
