const { execFileSync } = require('node:child_process'),
  path = require('node:path'),
  fs = require('node:fs')
const { ffmpeg, ffprobe, digest } = require('../engine/media.cjs')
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
function archiveDir(version, override, published) {
  const dir = override ?? `dist/${version}`
  if (!/^dist(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)+$/.test(dir))
    throw Error('ACUT_DIST_DIR 需要 dist/ 下的空目录，例如 dist/1.0.6/release-1')
  let part = '.'
  for (const name of dir.split('/')) {
    part = path.join(part, name)
    const entry = fs.lstatSync(part, { throwIfNoEntry: false })
    if (!entry) break
    if (!entry.isDirectory()) throw Error(`归档路径不是目录或含有链接：${part}`)
  }
  if ((published || override !== undefined) && fs.existsSync(dir) && fs.readdirSync(dir).length)
    throw Error(`拒绝覆盖已有归档：${dir}，请指定新的 ACUT_DIST_DIR`)
  return dir
}
function stageMedia(tmp, published) {
  const tools = { ffmpeg, ffprobe }
  const binaries = []
  for (const [name, source] of Object.entries(tools)) {
    const dest = path.join(tmp, name)
    fs.copyFileSync(fs.realpathSync(source), dest, fs.constants.COPYFILE_EXCL)
    fs.chmodSync(dest, 0o755)
    if (
      !execFileSync('/usr/bin/lipo', ['-archs', dest], { encoding: 'utf8' })
        .trim()
        .split(/\s+/)
        .includes('arm64')
    )
      throw Error(`${name} 不支持 Apple 芯片 arm64`)
    binaries.push(dest)
  }
  const [encoder, probe] = binaries
  if (published) {
    // Check the exact staged bytes rather than a potentially different tool on PATH.
    execFileSync(process.execPath, ['tools/notices.cjs', '--check'], {
      stdio: 'inherit',
      env: { ...process.env, ACUT_FFMPEG: encoder, ACUT_FFPROBE: probe },
    })
  } else console.warn('本地构建：未核对媒体工具来源和许可证；不能据此对外分发。')
  for (const file of binaries) {
    const name = path.basename(file)
    const banner = execFileSync(file, ['-version'], { encoding: 'utf8', timeout: 10000 })
    const version = banner.split(/\s+/)[2]
    if (!banner.startsWith(`${name} version `) || !version) throw Error(`请核对 ${name} 可执行文件`)
    console.log(`${name} ${version}`)
  }
  for (const [flag, required] of [
    ['-filters', 'ass'],
    ['-encoders', 'libx264'],
  ]) {
    const output = execFileSync(encoder, ['-hide_banner', flag], { encoding: 'utf8', timeout: 10000 })
    if (!output.split('\n').some((line) => line.trim().split(/\s+/)[1] === required))
      throw Error(`FFmpeg 缺少 ${required}，请更换 ACUT_FFMPEG`)
  }
  return binaries
}
async function build() {
  const version = require('./release.cjs').checkRelease()
  const published = process.env.ACUT_PUBLIC === '1'
  const out = archiveDir(version, process.env.ACUT_DIST_DIR, published)
  for (const file of runtime) {
    if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== path.resolve(file))
      throw Error(`构建文件不能是链接：${file}`)
  }
  const name = 'Acut',
    arch = 'arm64',
    platform = 'darwin'
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'acut-package-'))
  try {
    const binaries = stageMedia(tmp, published)
    const icon = path.join(tmp, 'Acut.icns'),
      set = path.join(tmp, 'Acut.iconset')
    fs.mkdirSync(set)
    execFileSync('swift', ['tools/icon.swift', set])
    execFileSync('iconutil', ['-c', 'icns', set, '-o', icon])
    const { packager } = require('@electron/packager')
    const [dir] = await packager({
      dir: '.',
      electronZipDir: cachedRuntime(platform, arch),
      out,
      name,
      arch,
      platform,
      icon,
      overwrite: !published && process.env.ACUT_DIST_DIR === undefined,
      asar: false,
      appBundleId: 'studio.feifan.acut',
      extraResource: binaries,
      ignore,
      extendInfo: {
        CFBundleDocumentTypes: [
          { CFBundleTypeExtensions: ['acut'], CFBundleTypeName: 'Acut 审片记录', CFBundleTypeRole: 'Editor' },
        ],
      },
    })
    const app = path.join(dir, 'Acut.app')
    const root = path.join(app, 'Contents/Resources/app')
    for (const file of binaries) {
      const destination = path.join(app, 'Contents/Resources', path.basename(file))
      fs.accessSync(destination, fs.constants.X_OK)
      if (!fs.lstatSync(destination).isFile() || digest(file) !== digest(destination))
        throw Error(`应用内的 ${path.basename(file)} 与构建输入不符`)
    }
    if (fs.existsSync(path.join(root, 'node_modules/@ffprobe-installer/darwin-arm64')))
      throw Error('包内仍包含旧版 ffprobe，请在干净目录重新 npm ci')
    for (const file of runtime) {
      if (digest(file) !== digest(path.join(root, file))) throw Error(`构建内容不匹配：${file}`)
    }
    const manifest = path.join(root, 'package.json')
    const metadata = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    metadata.publicRepository = published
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
module.exports = { archiveDir }
if (require.main === module)
  build().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
