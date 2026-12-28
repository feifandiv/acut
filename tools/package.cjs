const { packager } = require('@electron/packager')
const { execFileSync } = require('node:child_process'),
  path = require('node:path'),
  fs = require('node:fs')
const { ffmpeg, digest } = require('../engine/media.cjs')
const { runtime, ignore } = require('./files.cjs')
// Reuse only the exact runtime verified by the locked Electron package.
function cachedRuntime(platform, arch) {
  const version = require('electron/package.json').version
  const zip = 'electron-v' + version + '-' + platform + '-' + arch + '.zip'
  const checksum = require('electron/checksums.json')[zip]
  const cache = path.join(require('node:os').homedir(), 'Library', 'Caches', 'electron')
  if (!checksum || !fs.existsSync(cache)) return
  for (const entry of fs.readdirSync(cache, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = path.join(cache, entry.name),
      file = path.join(dir, zip)
    if (fs.existsSync(file) && digest(file) === checksum) return dir
  }
}
async function build() {
  const version = require('./release.cjs').checkRelease()
  if (!path.isAbsolute(ffmpeg)) throw Error('找不到 FFmpeg，请设置 ACUT_FFMPEG 为可执行文件的绝对路径')
  for (const [flag, required] of [
    ['-filters', 'ass'],
    ['-encoders', 'libx264'],
  ]) {
    const output = execFileSync(ffmpeg, ['-hide_banner', flag], { encoding: 'utf8' })
    if (!output.split('\n').some((line) => line.trim().split(/\s+/)[1] === required))
      throw Error(`FFmpeg 缺少 ${required}，请更换 ACUT_FFMPEG`)
  }
  for (const file of runtime) {
    if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== path.resolve(file))
      throw Error(`构建文件不能是链接：${file}`)
  }
  const name = 'Acut',
    arch = 'arm64',
    platform = 'darwin'
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'acut-package-'))
  try {
    const binary = path.join(tmp, 'ffmpeg')
    fs.copyFileSync(fs.realpathSync(ffmpeg), binary)
    fs.chmodSync(binary, 0o755)
    const icon = path.join(tmp, 'Acut.icns'),
      set = path.join(tmp, 'Acut.iconset')
    fs.mkdirSync(set)
    execFileSync('swift', ['tools/icon.swift', set])
    execFileSync('iconutil', ['-c', 'icns', set, '-o', icon])
    const [dir] = await packager({
      dir: '.',
      electronZipDir: cachedRuntime(platform, arch),
      out: path.join('dist', version),
      name,
      arch,
      platform,
      icon,
      overwrite: true,
      asar: false,
      appBundleId: 'studio.feifan.acut',
      extraResource: [binary],
      ignore,
      extendInfo: {
        CFBundleDocumentTypes: [
          { CFBundleTypeExtensions: ['acut'], CFBundleTypeName: 'Acut 审片记录', CFBundleTypeRole: 'Editor' },
        ],
      },
    })
    const app = path.join(dir, 'Acut.app')
    const root = path.join(app, 'Contents/Resources/app')
    for (const file of runtime) {
      if (digest(file) !== digest(path.join(root, file))) throw Error(`构建内容不匹配：${file}`)
    }
    const manifest = path.join(root, 'package.json')
    const metadata = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    metadata.publicRepository = process.env.ACUT_PUBLIC === '1'
    delete metadata.scripts
    delete metadata.devDependencies
    fs.writeFileSync(manifest, JSON.stringify(metadata, null, 2) + '\n')
    const chromium = 'LICENSES.chromium.html'
    fs.copyFileSync(path.join(dir, chromium), path.join(root, 'licenses', chromium))
    if (digest(path.join(dir, 'LICENSE')) !== digest(path.join(root, 'licenses/Electron-LICENSE')))
      throw Error('Electron 许可不匹配，请重新核对第三方声明')
    const builtIcon = path.join(app, 'Contents/Resources/electron.icns')
    if (!fs.readFileSync(builtIcon).equals(fs.readFileSync(icon))) throw Error('应用图标没有正确写入')
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app])
    execFileSync('codesign', ['--verify', '--deep', '--strict', app])
    console.log(app)
  } finally {
    if (
      path.dirname(tmp) === path.resolve(require('node:os').tmpdir()) &&
      path.basename(tmp).startsWith('acut-package-')
    )
      fs.rmSync(tmp, { recursive: true })
  }
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
