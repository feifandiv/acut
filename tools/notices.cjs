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
  'media-licenses.txt': '55b3e40a073755fe191773a85654868e18a9b394372a14f2e6127def1990f2aa',
}
for (const [name, expected] of Object.entries(texts)) {
  if (digest(file(`licenses/${name}`)) !== expected) throw Error(`上游许可已变更：${name}`)
}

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
  if (!/^[\w.-]+\/[\w.-]+$/.test(slug)) throw Error(`请核实项目来源：${id}`)
  const url = `https://github.com/${slug}`
  const notices = fs
    .readdirSync(file(dir))
    .filter((n) => /^(licen[cs]e|copying|notice|copyright)(\.|$)/i.test(n))
    .sort()
  const body = notices.map((n) => read(`${dir}/${n}`)).join('\n')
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

// Pin the release inputs, not a local installation path. The app is signed separately.
const sourceArchive = `Acut-${version}-media-source.tar.gz`
const lock = 'tools/media/sources.lock'
if (digest(file(lock)) !== '820144dd7516e6c0a84aa94e3f2dcb2993b1046e46b9b219ecfff84d057a8260')
  throw Error('媒体源码已变更，请重新核对版本、许可和全部配套文件')
const components = [
  ['FFmpeg 7.1.6', 'FFmpeg developers；本次配置 GPL-2.0-or-later，另见 IJG 等声明'],
  ['x264 b35605ace3ddf7c1a5d67a2eb553f034aef41d55', 'x264 project；GPL-2.0-or-later'],
  ['FreeType 2.14.3', 'FreeType Project；本构建选择 GPL-2.0-or-later，部分文件另有许可'],
  ['GNU FriBidi 1.0.18', 'Dov Grobgeld、Behdad Esfahbod 等；LGPL-2.1-or-later'],
  ['HarfBuzz 15.2.0', 'HarfBuzz authors；Old MIT、MIT、ISC 等'],
  ['libass 0.17.5', 'libass contributors；ISC，含 BSD-2-Clause 组件'],
  ['pkgconf 2.3.0', 'pkgconf authors；ISC 等。仅构建时使用，不随应用分发'],
]
const inputs = read(lock)
  .trim()
  .split('\n')
  .map((line, index) => {
    const [sha, url] = line.split(' ')
    const [name, terms] = components[index]
    return `| [${name}](${url}) | ${terms} | \`${sha}\` |`
  })
  .join('\n')
// Regeneration is an explicit maintainer action. Never re-pin to a PATH fallback.
if (!check && (!process.env.ACUT_FFMPEG || !process.env.ACUT_FFPROBE))
  throw Error('重新生成前，请用 ACUT_FFMPEG 和 ACUT_FFPROBE 指定已核实的工具')
const previous = check ? read('THIRD_PARTY_NOTICES.md') : ''
function binary(name, exe) {
  const sha = digest(exe)
  if (!path.isAbsolute(exe) || (check && !previous.includes(`### ${name}\n\n打包前 SHA-256：\`${sha}\``)))
    throw Error(`${name} 不匹配发行输入，请复核来源、配置、许可和对应源码后再更新指纹。`)
  const run = (...args) => execFileSync(exe, args, { encoding: 'utf8', timeout: 10000 }).trimEnd()
  const terms = run('-hide_banner', '-L').replace(/\s+/g, ' ')
  if (!terms.includes('GNU General Public License') || !terms.includes('either version 2'))
    throw Error(`请核实 ${name} 的 GPL 版本`)
  const banner = run('-version').replace(/[ \t]+$/gm, '')
  const config = banner.match(/^configuration: (.+)$/m)?.[1]
  const flags = new Set(config?.split(/\s+/))
  const required = [
    '--disable-autodetect',
    '--disable-shared',
    '--enable-static',
    '--disable-network',
    '--enable-gpl',
    '--enable-libx264',
    '--enable-libass',
    '--enable-zlib',
    '--enable-bzlib',
    '--enable-iconv',
    '--enable-audiotoolbox',
    '--enable-videotoolbox',
  ]
  if (
    !banner.startsWith(`${name} version 7.1.6 `) ||
    required.some((flag) => !flags.has(flag)) ||
    [...flags].some(
      (flag) => flag.startsWith('--enable-') && flag !== '--enable-indev=lavfi' && !required.includes(flag),
    )
  )
    throw Error(`请核实 ${name} 的版本、依赖与构建配置`)
  if (/\/Users\/|\/private\/|\/Volumes\/|\/var\/folders\//.test(banner))
    throw Error(`${name} 含本机构建路径，请先修正构建配置`)
  return { config, text: `打包前 SHA-256：\`${sha}\`\n\n\`\`\`text\n${banner}\n\`\`\`` }
}
const encoder = binary('ffmpeg', ffmpeg)
const probe = binary('ffprobe', ffprobe)
if (encoder.config !== probe.config) throw Error('两个媒体工具的构建配置不一致')
const notices = `# Acut ${version} · 第三方声明 / Third-party notices

Acut 的 [MIT 许可](LICENSE) 仅适用于自研代码。第三方组件受各自许可约束。下列内容对应本版本的官方候选构建，非官方或自行更换工具的构建可能不同。

## 独立媒体程序 / Standalone media programs

Acut 以子进程调用 \`Contents/Resources/ffmpeg\` 与 \`Contents/Resources/ffprobe\`。两者从同一份 FFmpeg 7.1.6 源码启用 GPL 编译，均按 [GNU GPL v2 或后续版本](licenses/GPL-2.0.txt) 提供，不作任何担保。静态链接的 [GNU FriBidi 适用 LGPL v2.1 或后续版本](licenses/LGPL-2.1.txt)。[媒体组件许可与署名](licenses/media-licenses.txt)含版权人、许可条件、免责声明和附加条款。软件许可不代表另外授予第三方专利权。

**取得对应源码：** 发布时，从 GitHub 上 feifandiv/acut 的 v${version} Release 下载与 Mac ZIP 并列的 \`${sourceArchive}\`，按同页 \`SHA256SUMS\` 校验。它不是 GitHub 自动生成的应用源码 ZIP。媒体源码包应与安装包同时提供，包含 \`upstream/\` 中七个未改动的原始归档及 \`sources.lock\`、\`build.sh\`、\`README.md\`。按其中说明可修改库、重新编译并重新链接程序，允许为调试这些修改而逆向工程。此说明本身不表示已经发布。

Both standalone tools are built from FFmpeg 7.1.6 under GPL-2.0-or-later, with no warranty. They use GNU FriBidi under LGPL-2.1-or-later. On release, get \`${sourceArchive}\` alongside the Mac ZIP in the same feifandiv/acut v${version} GitHub Release and verify against SHA256SUMS. The archive includes the unmodified upstream sources, build script, checksums and instructions. You may modify the libraries, rebuild and relink the tools, and reverse engineer for debugging such changes. This is not a release announcement.

This software is based in part on the work of the Independent JPEG Group. Acut did not modify FFmpeg's \`libavcodec/jfdctfst.c\`, \`libavcodec/jfdctint_template.c\` or \`libavcodec/jrevdct.c\`.

### 媒体源码清单

| 原始归档 | 署名与许可 | SHA-256 |
| --- | --- | --- |
${inputs}

字幕排版使用 [Unicode 数据](https://www.unicode.org/license.txt)，附加条款见媒体许可合订本。macOS 的系统库与框架（包括 zlib、bzip2、iconv、CoreText、AudioToolbox 和 VideoToolbox）由操作系统提供，不随此应用另行分发。两项输入的版本、配置和库版本来自各自的 \`-version\`，许可由 \`-hide_banner -L\` 核对。以下是应用打包前两项输入文件的摘要，不是 ZIP 或源码包的摘要。

### ffmpeg

${encoder.text}

### ffprobe

${probe.text}

## 桌面运行时

- [Electron ${electron.electron}](https://github.com/electron/electron/releases/tag/v${electron.electron})：Electron contributors、GitHub Inc.，[MIT 正文](licenses/Electron-LICENSE)。
- [Node.js ${electron.node}](https://github.com/nodejs/node/tree/v${electron.node})：Node.js contributors 等，[MIT 与内含组件声明](licenses/Node-LICENSE)。此处为 Electron 内嵌版本，不是开发机的 Node.js。
- [Chromium ${electron.chrome}](https://www.chromium.org/) 及其他内嵌组件：按各自许可。Electron 原始声明在开发目录 \`node_modules/electron/dist/LICENSES.chromium.html\`，打包时复制到 \`Contents/Resources/app/licenses/LICENSES.chromium.html\`；不另存入源码仓库。SHA-256：\`${chromium}\`。

## 图标、演示与字体

- 界面图标：[Lucide](https://github.com/lucide-icons/lucide)（ISC，Lucide Contributors，见下方合订本），部分源自 Cole Bemis 的 [Feather](https://github.com/feathericons/feather)（[MIT 正文](licenses/Feather-MIT.txt)）。
- Acut 标志与应用图标由项目自制。教程视频、步骤图及说明截图使用作者制作的示例；测试图为合成几何图。微信二维码仅供联系作者，不能据此冒用其身份。自研代码的 MIT 声明不授予第三方标识、联系方式或素材的额外权利。
- 界面调用系统字体，不分发系统字体文件。新增素材或更换依赖时需重新核实来源与授权。

## npm 生产依赖

按锁文件与已安装包核对 ${production.length} 个实例，合并同名、同版本且声明相同的条目后共 ${entries.length} 项。[版权和许可原文合订本](licenses/runtime.txt) 按包名、版本列出。仅用于构建、格式化或测试的工具不作为随包依赖列入。

| 项目 | 版本 | 包声明许可 |
| --- | --- | --- |
${table}

## 复查

维护者在 macOS arm64 执行 \`npm ci\`，用 \`ACUT_FFMPEG\` 和 \`ACUT_FFPROBE\` 指定上述原始输入的绝对路径，运行 \`node tools/notices.cjs --check\` 离线复核；不带参数则重建声明、npm 合订本和 Electron 许可。更换工具、编译选项或源码时须先重新核对和更新许可、指纹及配套源码。开发者本地修改后无需复用发行指纹。此检查不代替发布物核对或法律意见。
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
  `第三方声明${check ? '核对' : '生成'}完成：${production.length} 个生产实例，${entries.length} 项。须配套提供 ${sourceArchive}。`,
)
