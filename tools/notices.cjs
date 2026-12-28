// Offline rebuild of the notices for the audited macOS arm64 candidate.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { digest, ffmpeg, ffprobe } = require('../engine/media.cjs')
const { version, packages } = require('../package-lock.json')
const root = path.resolve(__dirname, '..')
const file = (name) => path.join(root, name)
const read = (name) => fs.readFileSync(file(name), 'utf8')
const check = process.argv[2] === '--check'
if (process.argv.length !== (check ? 3 : 2)) throw Error('node tools/notices.cjs [--check]')
if (version !== require('../package.json').version) throw Error('请同步版本和锁文件')

// Review each upstream file before updating its digest. Do not normalize license text.
const texts = {
  'Feather-MIT.txt': '308028e93fcf84972523cdf6e616f73168546b4953895f516d01287f16fe7bee',
  'GPL-2.0.txt': '8177f97513213526df2cf6184d8ff986c675afb514d4e68a404010521b880643',
  'LGPL-2.1.txt': 'b634ab5640e258563c536e658cad87080553df6f34f62269a21d554844e58bfe',
  'Node-LICENSE': '4573185d56580da2b890ba34a85a409257640f1c5632eade4300137266194d18',
  'fribidi-1.0.13.txt': '32434afcc8666ba060e111d715bfdb6c2d5dd8a35fa4d3ab8ad67d8f850d2f2b',
  'harfbuzz-9.0.0.txt': 'ba8f810f2455c2f08e2d56bb49b72f37fcf68f1f4fade38977cfd7372050ad64',
  'imageio-ffmpeg-BSD.txt': 'eca73421d0c905a92e952a553d4d58919c5a507c2c2c76e3c0cf9ba408c299e4',
  'libass-0.17.1.txt': 'f7e30699d02798351e7f839e3d3bfeb29ce65e44efa7735c225464c4fd7dfe9c',
  'libvpx-1.14.0.txt': '8267348d5af1262c11d1a08de2f5afc77457755f1ac658627dd9acf71011d615',
  'libvpx-patents-1.14.0.txt': 'cc3273e0694ea5896145e0677699b53471b03ea43021ddc50e7923fbb9f5023c',
}
for (const [name, expected] of Object.entries(texts)) {
  if (digest(file(`licenses/${name}`)) !== expected) throw Error(`上游许可已变更：${name}`)
}

const installer = '@ffprobe-installer/darwin-arm64'
const rows = new Map()
const production = Object.keys(packages)
  .filter((dir) => dir && !packages[dir].dev)
  .sort()
for (const dir of production) {
  const pkg = JSON.parse(read(`${dir}/package.json`))
  const { name, version, license, repository } = pkg
  const locked = packages[dir]
  if (
    !dir.endsWith(`node_modules/${name}`) ||
    !license ||
    license !== locked.license ||
    version !== locked.version
  )
    throw Error(`安装内容和锁文件不符：${dir}，请运行 npm ci`)
  const id = `${name}@${version}`
  const slug = (repository?.url || repository || '').replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '')
  if (name !== installer && !/^[\w.-]+\/[\w.-]+$/.test(slug)) throw Error(`请核实项目来源：${id}`)
  const url =
    name === installer ? `https://www.npmjs.com/package/${name}/v/${version}` : `https://github.com/${slug}`
  const notices = fs
    .readdirSync(file(dir))
    .filter((n) => /^(licen[cs]e|copying|notice|copyright)(\.|$)/i.test(n))
    .sort()
  let body = notices.map((n) => read(`${dir}/${n}`)).join('\n')
  if (name === installer && version === '5.0.1' && !notices.length)
    body = `Package author: Honeyside. See LGPL-2.1.txt and THIRD_PARTY_NOTICES.md for ffprobe.\n`
  if (!body.trim() || body.includes('\uFFFD')) throw Error(`缺失或无法读取许可：${id}`)
  const entry = { name, version, license, url, body }
  if (rows.has(id) && JSON.stringify(rows.get(id)) !== JSON.stringify(entry))
    throw Error(`同版本声明不一致：${id}`)
  rows.set(id, entry)
}
const entries = [...rows.keys()].sort().map((id) => rows.get(id))
const runtime = entries
  .map(
    ({ name, version, license, url, body }) =>
      `===== ${name}@${version} (${license}) =====\n${url}\n\n${body}`,
  )
  .join('\n\n')
const table = entries
  .map(({ name, version, license, url }) => `| [${name}](${url}) | ${version} | ${license} |`)
  .join('\n')

const dist = 'node_modules/electron/dist'
const electron = JSON.parse(
  execFileSync(require('electron'), ['-p', 'JSON.stringify(process.versions)'], {
    encoding: 'utf8',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 10000,
  }),
)
const chromium = digest(file(`${dist}/LICENSES.chromium.html`))
if (
  electron.electron !== packages['node_modules/electron'].version ||
  electron.node !== '24.15.0' ||
  chromium !== '99c4b8b4f39dc4393b880d315c878955993c7cebf754e604717682cfdfca285a'
)
  throw Error('Electron 运行时变化，请核实 Chromium 和 Node.js 对应许可')

// Attribution and codec probes below refer only to these exact pre-signing inputs.
function binary(name, exe, expected, license) {
  if (!path.isAbsolute(exe) || digest(exe) !== expected)
    throw Error(`${name} 不匹配本候选。请核实来源、依赖、构建选项和许可，不能沿用旧声明。`)
  const run = (...args) => execFileSync(exe, args, { encoding: 'utf8', timeout: 10000 }).trimEnd()
  if (!run('-hide_banner', '-L').replace(/\s+/g, ' ').includes(license)) throw Error(`请核实 ${name} 许可`)
  const banner = run('-version')
    .replace(/--prefix=\S+/g, '--prefix=<build-prefix>')
    .replace(/[ \t]+$/gm, '')
  return `签名前 SHA-256：\`${expected}\`\n\n\`\`\`text\n${banner}\n\`\`\``
}
const encoder = binary(
  'ffmpeg',
  ffmpeg,
  '6d175a4743ca50256e89a8cdd731100f9cee33bd79aeea46894d209410dc6617',
  'GNU General Public License',
)
const probe = binary(
  'ffprobe',
  ffprobe,
  'c846d5db9d3b5bc33f987725e21f3ea14953931221c191575918e907ad6c18ff',
  'GNU Lesser General Public License',
)
const notices = `# Acut ${version} · 第三方声明 / Third-party notices

本清单对应 macOS arm64 本机候选。Acut 的 [MIT 许可](LICENSE) 仅适用于自研代码。第三方组件受各自许可约束；保留其版权、授权与免责条款。

**此候选不用于公开分发。** 尚未取得和核验下列媒体程序的完整对应源码。上游源码链接不等于这两个二进制的完整对应源码，也不是书面供源承诺。此清单不替代法律意见。

**Local candidate only.** The MIT license for Acut does not cover third-party components. Do not publish this binary bundle before verifying and providing complete corresponding source and the required notices.

## 独立媒体程序

Acut 通过子进程调用两个命令行程序。下列版本、版权、配置和库版本来自各自的 \`-version\`，只隐去构建机的安装前缀；许可按 \`-hide_banner -L\` 核对。摘要对应 Acut 签名前的输入文件，不是签名后文件或压缩包的摘要。

### FFmpeg 7.1 · GPL-2.0-or-later

- 来源：[imageio-ffmpeg 0.6.0](https://pypi.org/project/imageio-ffmpeg/0.6.0/) 中的 \`ffmpeg-macos-aarch64-v7.1\`，打包为 \`Contents/Resources/ffmpeg\`。没有打包其 Python 代码；[来源包的 BSD-2-Clause 声明](licenses/imageio-ffmpeg-BSD.txt) 不覆盖 FFmpeg。
- [GPL v2 正文](licenses/GPL-2.0.txt) · [FFmpeg n7.1](https://github.com/FFmpeg/FFmpeg/tree/n7.1) · [上游源码归档](https://ffmpeg.org/releases/ffmpeg-7.1.tar.xz)。该构建启用了 \`--enable-gpl\`，不能按默认 LGPL 构建处理。

${encoder}

### ffprobe n4.4.1 · LGPL-2.1-or-later

- 来源：[Honeyside 的 @ffprobe-installer/darwin-arm64 5.0.1](https://www.npmjs.com/package/@ffprobe-installer/darwin-arm64/v/5.0.1)。安装包元数据标记为 LGPL-2.1，未附许可文本；应用中的文件位于 \`Contents/Resources/app/node_modules/@ffprobe-installer/darwin-arm64/ffprobe\`。
- [LGPL v2.1 正文](licenses/LGPL-2.1.txt) · [FFmpeg n4.4.1](https://github.com/FFmpeg/FFmpeg/tree/n4.4.1) · [上游源码归档](https://ffmpeg.org/releases/ffmpeg-4.4.1.tar.xz)。程序自报的 configuration 为空，不能据此确认完整构建选项。

${probe}

### FFmpeg 外部库及尚缺的材料

单帧编码信息、码流标记和字幕渲染日志可识别下列版本。版本字符串不是对应源码证明；表中的分支版本仍需核实具体提交、补丁和所有附加条款。

| 项目 | 检测到的版本 | 上游许可线索或已附声明 |
| --- | --- | --- |
| [x264](https://www.videolan.org/developers/x264.html) | core 164 r3190 7ed753b | GPL v2 或后续版本 |
| [x265](https://www.videolan.org/developers/x265.html) | 3.5+115-3cf6c1e53 | GPL v2 或后续版本 |
| [libaom](https://aomedia.googlesource.com/aom/) | 3.6.0-274-gb7ebfe882 | BSD-2-Clause 与专利声明 |
| [SVT-AV1](https://gitlab.com/AOMediaCodec/SVT-AV1) | 1.8.0-16-g012190ad | BSD 与专利声明 |
| [libvpx](https://github.com/webmproject/libvpx/tree/v1.14.0) | 1.14.0 | [BSD-3-Clause](licenses/libvpx-1.14.0.txt) · [专利声明](licenses/libvpx-patents-1.14.0.txt) |
| [libass](https://github.com/libass/libass/tree/0.17.1) | 0.17.1 | [ISC](licenses/libass-0.17.1.txt) |
| [FriBidi](https://github.com/fribidi/fribidi/tree/v1.0.13) | 1.0.13 | [LGPL v2.1](licenses/fribidi-1.0.13.txt) |
| [HarfBuzz](https://github.com/harfbuzz/harfbuzz/tree/9.0.0) | 9.0.0 | [Old MIT 等](licenses/harfbuzz-9.0.0.txt) |

配置还列出 [VMAF](https://github.com/Netflix/vmaf)、[OpenJPEG](https://github.com/uclouvain/openjpeg)、[Opus](https://opus-codec.org/)、[LAME](https://lame.sourceforge.io/)、[WebP](https://developers.google.com/speed/webp)、[FreeType](https://freetype.org/)、[Fontconfig](https://www.fontconfig.org/)、[Theora](https://www.theora.org/)、[Vorbis](https://xiph.org/vorbis/)、[Snappy](https://github.com/google/snappy)、[vid.stab](https://github.com/georgmartius/vid.stab)、[zimg](https://github.com/sekrit-twc/zimg)、[Kvazaar](https://github.com/ultravideo/kvazaar)。其具体版本、使用的许可和间接依赖尚未核实，配置行不是完整静态链接清单。

公开二进制前，需向构建方取得完整材料或改用能从已知源码重建的版本。逐一核对两个程序与所链接库的源码、版权声明、许可兼容性、补丁、配置、构建和安装脚本以及适用的重新链接材料。验证构建后，按适用条款在下载处同时提供完整对应源码归档、校验值和获取说明。参阅 [FFmpeg 许可与分发说明](https://ffmpeg.org/legal.html)。

## 桌面运行时

- [Electron ${electron.electron}](https://github.com/electron/electron/releases/tag/v${electron.electron})：Electron contributors、GitHub Inc.，[MIT 正文](licenses/Electron-LICENSE)。
- [Node.js ${electron.node}](https://github.com/nodejs/node/tree/v${electron.node})：Node.js contributors 等，[MIT 与内含组件声明](licenses/Node-LICENSE)。此处为 Electron 内嵌版本，不是开发机的 Node.js。
- [Chromium ${electron.chrome}](https://www.chromium.org/) 及其他内嵌组件：按各自许可。Electron 原始声明在开发目录 \`node_modules/electron/dist/LICENSES.chromium.html\`，打包时复制到 \`Contents/Resources/app/licenses/LICENSES.chromium.html\`；不另存入源码仓库。SHA-256：\`${chromium}\`。

## 图标、演示与字体

- 界面图标：[Lucide](https://github.com/lucide-icons/lucide)（ISC，Lucide Contributors，见下方合订本），部分源自 Cole Bemis 的 [Feather](https://github.com/feathericons/feather)（[MIT 正文](licenses/Feather-MIT.txt)）。
- Acut 标志与应用图标由项目自制。教程视频、步骤图及说明截图使用作者制作的示例；测试图为合成几何图。微信二维码仅供联系作者，不能据此冒用其身份。自研代码的 MIT 声明不授予第三方标识、联系方式或素材的额外权利。
- 界面调用系统字体，不分发系统字体文件。新增素材或更换依赖时需重新核实来源与授权。

## npm 生产依赖

按锁文件与已安装包核对 ${production.length} 个实例，合并同名、同版本且声明相同的条目后共 ${entries.length} 项。[版权和许可原文合订本](licenses/runtime.txt) 按包名、版本列出；ffprobe 的正文单列于上文。仅用于构建、格式化或测试的工具不作为随包依赖列入。

| 项目 | 版本 | 包声明许可 |
| --- | --- | --- |
${table}

## 复查

在 macOS arm64 执行 \`npm ci\` 并选择与候选相同的 FFmpeg 后，用 \`node tools/notices.cjs --check\` 离线核查，用 \`node tools/notices.cjs\` 重建清单、合订本和 Electron 声明。若二进制不同，需先重新核实并更新生成脚本中的来源和证据。校验通过只表示清单与输入相符，不表示已具备公开分发条件。
`
for (const [name, content] of Object.entries({
  'licenses/Electron-LICENSE': read(`${dist}/LICENSE`),
  'licenses/runtime.txt': runtime,
  'THIRD_PARTY_NOTICES.md': notices,
})) {
  if (!check) fs.writeFileSync(file(name), content)
  else if (!fs.existsSync(file(name)) || read(name) !== content) throw Error(`声明缺失或已过期：${name}`)
}
console.log(
  `第三方声明${check ? '核对' : '生成'}完成：${production.length} 个生产实例，${entries.length} 项。媒体完整对应源码仍待核实。`,
)
