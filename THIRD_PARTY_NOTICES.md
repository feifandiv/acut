# Acut 1.0.6 · 第三方声明 / Third-party notices

Acut 的 [MIT 许可](LICENSE) 仅适用于自研代码。第三方组件受各自许可约束。下列内容对应本版本的官方候选构建，非官方或自行更换工具的构建可能不同。

## 独立媒体程序 / Standalone media programs

Acut 以子进程调用 `Contents/Resources/ffmpeg` 与 `Contents/Resources/ffprobe`。两者从同一份 FFmpeg 7.1.6 源码启用 GPL 编译，均按 [GNU GPL v2 或后续版本](licenses/GPL-2.0.txt) 提供，不作任何担保。静态链接的 [GNU FriBidi 适用 LGPL v2.1 或后续版本](licenses/LGPL-2.1.txt)。[媒体组件许可与署名](licenses/media-licenses.txt)含版权人、许可条件、免责声明和附加条款。软件许可不代表另外授予第三方专利权。

**取得对应源码：** 发布时，从 GitHub 上 feifandiv/acut 的 v1.0.6 Release 下载与 Mac ZIP 并列的 `Acut-1.0.6-media-source.tar.gz`，按同页 `SHA256SUMS` 校验。它不是 GitHub 自动生成的应用源码 ZIP。媒体源码包应与安装包同时提供，包含 `upstream/` 中七个未改动的原始归档及 `sources.lock`、`build.sh`、`README.md`。按其中说明可修改库、重新编译并重新链接程序，允许为调试这些修改而逆向工程。此说明本身不表示已经发布。

Both standalone tools are built from FFmpeg 7.1.6 under GPL-2.0-or-later, with no warranty. They use GNU FriBidi under LGPL-2.1-or-later. On release, get `Acut-1.0.6-media-source.tar.gz` alongside the Mac ZIP in the same feifandiv/acut v1.0.6 GitHub Release and verify against SHA256SUMS. The archive includes the unmodified upstream sources, build script, checksums and instructions. You may modify the libraries, rebuild and relink the tools, and reverse engineer for debugging such changes. This is not a release announcement.

This software is based in part on the work of the Independent JPEG Group. Acut did not modify FFmpeg's `libavcodec/jfdctfst.c`, `libavcodec/jfdctint_template.c` or `libavcodec/jrevdct.c`.

### 媒体源码清单

| 原始归档 | 署名与许可 | SHA-256 |
| --- | --- | --- |
| [FFmpeg 7.1.6](https://ffmpeg.org/releases/ffmpeg-7.1.6.tar.xz) | FFmpeg developers；本次配置 GPL-2.0-or-later，另见 IJG 等声明 | `d1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f` |
| [x264 b35605ace3ddf7c1a5d67a2eb553f034aef41d55](https://code.videolan.org/videolan/x264/-/archive/b35605ace3ddf7c1a5d67a2eb553f034aef41d55/x264-b35605ace3ddf7c1a5d67a2eb553f034aef41d55.tar.gz) | x264 project；GPL-2.0-or-later | `cd71a7515b0e9a012e1ac9b1f8415bebcaf6fc97d4db32286642ac4c0fbe24f9` |
| [FreeType 2.14.3](https://download.savannah.gnu.org/releases/freetype/freetype-2.14.3.tar.xz) | FreeType Project；本构建选择 GPL-2.0-or-later，部分文件另有许可 | `36bc4f1cc413335368ee656c42afca65c5a3987e8768cc28cf11ba775e785a5f` |
| [GNU FriBidi 1.0.18](https://github.com/fribidi/fribidi/releases/download/v1.0.18/fribidi-1.0.18.tar.xz) | Dov Grobgeld、Behdad Esfahbod 等；LGPL-2.1-or-later | `1de5e8073d035388b71d0b2d452b1da1f8caeea8a7702997b401fe1b6250727f` |
| [HarfBuzz 15.2.0](https://github.com/harfbuzz/harfbuzz/releases/download/15.2.0/harfbuzz-15.2.0.tar.xz) | HarfBuzz authors；Old MIT、MIT、ISC 等 | `e2ec49090744383cdbe7df808c1cedaafba06a97be8dc4211fe546ba585f12cb` |
| [libass 0.17.5](https://github.com/libass/libass/releases/download/0.17.5/libass-0.17.5.tar.xz) | libass contributors；ISC，含 BSD-2-Clause 组件 | `2dca25c0e0c837ddf00b52011b3f82cac1e4ddd3ad018227806b0c2288864acc` |
| [pkgconf 2.3.0](https://distfiles.ariadne.space/pkgconf/pkgconf-2.3.0.tar.xz) | pkgconf authors；ISC 等。仅构建时使用，不随应用分发 | `3a9080ac51d03615e7c1910a0a2a8df08424892b5f13b0628a204d3fcce0ea8b` |

字幕排版使用 [Unicode 数据](https://www.unicode.org/license.txt)，附加条款见媒体许可合订本。macOS 的系统库与框架（包括 zlib、bzip2、iconv、CoreText、AudioToolbox 和 VideoToolbox）由操作系统提供，不随此应用另行分发。两项输入的版本、配置和库版本来自各自的 `-version`，许可由 `-hide_banner -L` 核对。以下是应用打包前两项输入文件的摘要，不是 ZIP 或源码包的摘要。

### ffmpeg

打包前 SHA-256：`0f3a17e8c2675a256672ce618c573b2656fdc30e79a7d6d3e2b98d456696c476`

```text
ffmpeg version 7.1.6 Copyright (c) 2000-2026 the FFmpeg developers
built with Apple clang version 21.0.0 (clang-2100.1.1.101)
configuration: --prefix=/usr/local --arch=arm64 --cc=clang --disable-autodetect --disable-shared --enable-static --disable-debug --disable-doc --disable-ffplay --disable-network --disable-indevs --enable-indev=lavfi --disable-outdevs --enable-gpl --enable-libx264 --enable-libass --enable-zlib --enable-bzlib --enable-iconv --enable-audiotoolbox --enable-videotoolbox --pkg-config-flags=--static --extra-libs=-lc++
libavutil      59. 39.100 / 59. 39.100
libavcodec     61. 19.101 / 61. 19.101
libavformat    61.  7.103 / 61.  7.103
libavdevice    61.  3.100 / 61.  3.100
libavfilter    10.  5.100 / 10.  5.100
libswscale      8.  3.100 /  8.  3.100
libswresample   5.  3.100 /  5.  3.100
libpostproc    58.  3.100 / 58.  3.100
```

### ffprobe

打包前 SHA-256：`7c3c4c0cd407038c71faa0581232e57f3bf49f8a93f9357a020348c3ffec7720`

```text
ffprobe version 7.1.6 Copyright (c) 2007-2026 the FFmpeg developers
built with Apple clang version 21.0.0 (clang-2100.1.1.101)
configuration: --prefix=/usr/local --arch=arm64 --cc=clang --disable-autodetect --disable-shared --enable-static --disable-debug --disable-doc --disable-ffplay --disable-network --disable-indevs --enable-indev=lavfi --disable-outdevs --enable-gpl --enable-libx264 --enable-libass --enable-zlib --enable-bzlib --enable-iconv --enable-audiotoolbox --enable-videotoolbox --pkg-config-flags=--static --extra-libs=-lc++
libavutil      59. 39.100 / 59. 39.100
libavcodec     61. 19.101 / 61. 19.101
libavformat    61.  7.103 / 61.  7.103
libavdevice    61.  3.100 / 61.  3.100
libavfilter    10.  5.100 / 10.  5.100
libswscale      8.  3.100 /  8.  3.100
libswresample   5.  3.100 /  5.  3.100
libpostproc    58.  3.100 / 58.  3.100
```

## 桌面运行时

- [Electron 40.10.6](https://github.com/electron/electron/releases/tag/v40.10.6)：Electron contributors、GitHub Inc.，[MIT 正文](licenses/Electron-LICENSE)。
- [Node.js 24.15.0](https://github.com/nodejs/node/tree/v24.15.0)：Node.js contributors 等，[MIT 与内含组件声明](licenses/Node-LICENSE)。此处为 Electron 内嵌版本，不是开发机的 Node.js。
- [Chromium 144.0.7559.236](https://www.chromium.org/) 及其他内嵌组件：按各自许可。Electron 原始声明在开发目录 `node_modules/electron/dist/LICENSES.chromium.html`，打包时复制到 `Contents/Resources/app/licenses/LICENSES.chromium.html`；不另存入源码仓库。SHA-256：`99c4b8b4f39dc4393b880d315c878955993c7cebf754e604717682cfdfca285a`。

## 图标、演示与字体

- 界面图标：[Lucide](https://github.com/lucide-icons/lucide)（ISC，Lucide Contributors，见下方合订本），部分源自 Cole Bemis 的 [Feather](https://github.com/feathericons/feather)（[MIT 正文](licenses/Feather-MIT.txt)）。
- Acut 标志与应用图标由项目自制。教程视频、步骤图及说明截图使用作者制作的示例；测试图为合成几何图。微信二维码仅供联系作者，不能据此冒用其身份。自研代码的 MIT 声明不授予第三方标识、联系方式或素材的额外权利。
- 界面调用系统字体，不分发系统字体文件。新增素材或更换依赖时需重新核实来源与授权。

## npm 生产依赖

按锁文件与已安装包核对 96 个实例，合并同名、同版本且声明相同的条目后共 93 项。[版权和许可原文合订本](licenses/runtime.txt) 按包名、版本列出。仅用于构建、格式化或测试的工具不作为随包依赖列入。

| 项目 | 版本 | 包声明许可 |
| --- | --- | --- |
| [@hono/node-server](https://github.com/honojs/node-server) | 2.1.13 | MIT |
| [@modelcontextprotocol/sdk](https://github.com/modelcontextprotocol/typescript-sdk) | 1.32.2 | MIT |
| [accepts](https://github.com/jshttp/accepts) | 2.0.0 | MIT |
| [ajv-formats](https://github.com/ajv-validator/ajv-formats) | 3.0.1 | MIT |
| [ajv](https://github.com/ajv-validator/ajv) | 8.20.0 | MIT |
| [body-parser](https://github.com/expressjs/body-parser) | 2.4.0 | MIT |
| [bytes](https://github.com/visionmedia/bytes.js) | 3.1.2 | MIT |
| [call-bind-apply-helpers](https://github.com/ljharb/call-bind-apply-helpers) | 1.0.2 | MIT |
| [call-bound](https://github.com/ljharb/call-bound) | 1.0.4 | MIT |
| [content-disposition](https://github.com/jshttp/content-disposition) | 2.0.1 | MIT |
| [content-type](https://github.com/jshttp/content-type) | 1.0.5 | MIT |
| [content-type](https://github.com/jshttp/content-type) | 2.1.0 | MIT |
| [cookie-signature](https://github.com/visionmedia/node-cookie-signature) | 1.2.2 | MIT |
| [cookie](https://github.com/jshttp/cookie) | 0.7.2 | MIT |
| [cors](https://github.com/expressjs/cors) | 2.8.6 | MIT |
| [cross-spawn](https://github.com/moxystudio/node-cross-spawn) | 7.1.2 | MIT |
| [debug](https://github.com/debug-js/debug) | 4.4.3 | MIT |
| [depd](https://github.com/dougwilson/nodejs-depd) | 2.0.0 | MIT |
| [dunder-proto](https://github.com/es-shims/dunder-proto) | 1.0.1 | MIT |
| [ee-first](https://github.com/jonathanong/ee-first) | 1.1.1 | MIT |
| [encodeurl](https://github.com/pillarjs/encodeurl) | 2.0.3 | MIT |
| [es-define-property](https://github.com/ljharb/es-define-property) | 1.0.1 | MIT |
| [es-errors](https://github.com/ljharb/es-errors) | 1.3.0 | MIT |
| [es-object-atoms](https://github.com/ljharb/es-object-atoms) | 1.1.2 | MIT |
| [escape-html](https://github.com/component/escape-html) | 1.0.3 | MIT |
| [etag](https://github.com/jshttp/etag) | 1.8.1 | MIT |
| [eventsource-parser](https://github.com/rexxars/eventsource-parser) | 3.1.1 | MIT |
| [eventsource](https://github.com/EventSource/eventsource) | 3.0.7 | MIT |
| [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit) | 8.7.6 | MIT |
| [express](https://github.com/expressjs/express) | 5.3.0 | MIT |
| [fast-deep-equal](https://github.com/epoberezkin/fast-deep-equal) | 3.1.3 | MIT |
| [fast-uri](https://github.com/fastify/fast-uri) | 3.1.9 | BSD-3-Clause |
| [finalhandler](https://github.com/pillarjs/finalhandler) | 2.1.1 | MIT |
| [forwarded](https://github.com/jshttp/forwarded) | 0.2.0 | MIT |
| [fresh](https://github.com/jshttp/fresh) | 2.0.0 | MIT |
| [function-bind](https://github.com/Raynos/function-bind) | 1.1.2 | MIT |
| [get-intrinsic](https://github.com/ljharb/get-intrinsic) | 1.3.0 | MIT |
| [get-proto](https://github.com/ljharb/get-proto) | 1.0.1 | MIT |
| [gopd](https://github.com/ljharb/gopd) | 1.2.0 | MIT |
| [has-symbols](https://github.com/inspect-js/has-symbols) | 1.1.0 | MIT |
| [hasown](https://github.com/inspect-js/hasOwn) | 2.0.4 | MIT |
| [hono](https://github.com/honojs/hono) | 4.13.27 | MIT |
| [http-errors](https://github.com/jshttp/http-errors) | 2.0.1 | MIT |
| [iconv-lite](https://github.com/pillarjs/iconv-lite) | 0.7.3 | MIT |
| [inherits](https://github.com/isaacs/inherits) | 2.0.4 | ISC |
| [ip-address](https://github.com/beaugunderson/ip-address) | 10.7.7 | MIT |
| [ipaddr.js](https://github.com/whitequark/ipaddr.js) | 1.9.1 | MIT |
| [is-promise](https://github.com/then/is-promise) | 4.0.0 | MIT |
| [isexe](https://github.com/isaacs/isexe) | 2.0.0 | ISC |
| [jose](https://github.com/panva/jose) | 6.3.1 | MIT |
| [json-schema-traverse](https://github.com/epoberezkin/json-schema-traverse) | 1.0.0 | MIT |
| [json-schema-typed](https://github.com/RemyRylan/json-schema-typed) | 8.0.2 | BSD-2-Clause |
| [lucide](https://github.com/lucide-icons/lucide) | 0.468.0 | ISC |
| [math-intrinsics](https://github.com/es-shims/math-intrinsics) | 1.1.0 | MIT |
| [media-typer](https://github.com/jshttp/media-typer) | 1.1.1 | MIT |
| [merge-descriptors](https://github.com/sindresorhus/merge-descriptors) | 2.0.0 | MIT |
| [mime-db](https://github.com/jshttp/mime-db) | 1.54.0 | MIT |
| [mime-types](https://github.com/jshttp/mime-types) | 3.0.2 | MIT |
| [ms](https://github.com/vercel/ms) | 2.1.3 | MIT |
| [negotiator](https://github.com/jshttp/negotiator) | 1.1.0 | MIT |
| [object-assign](https://github.com/sindresorhus/object-assign) | 4.1.1 | MIT |
| [object-inspect](https://github.com/inspect-js/object-inspect) | 1.14.0 | MIT |
| [on-finished](https://github.com/jshttp/on-finished) | 2.4.2 | MIT |
| [once](https://github.com/isaacs/once) | 1.4.0 | ISC |
| [parseurl](https://github.com/pillarjs/parseurl) | 1.3.3 | MIT |
| [path-key](https://github.com/sindresorhus/path-key) | 3.1.1 | MIT |
| [path-to-regexp](https://github.com/pillarjs/path-to-regexp) | 8.4.2 | MIT |
| [pkce-challenge](https://github.com/crouchcd/pkce-challenge) | 5.0.2 | MIT |
| [proxy-addr](https://github.com/jshttp/proxy-addr) | 2.0.8 | MIT |
| [qs](https://github.com/ljharb/qs) | 6.17.2 | BSD-3-Clause |
| [range-parser](https://github.com/jshttp/range-parser) | 1.3.0 | MIT |
| [raw-body](https://github.com/stream-utils/raw-body) | 3.0.2 | MIT |
| [require-from-string](https://github.com/floatdrop/require-from-string) | 2.0.2 | MIT |
| [router](https://github.com/pillarjs/router) | 2.3.0 | MIT |
| [safer-buffer](https://github.com/ChALkeR/safer-buffer) | 2.1.2 | MIT |
| [send](https://github.com/pillarjs/send) | 1.2.1 | MIT |
| [serve-static](https://github.com/expressjs/serve-static) | 2.2.1 | MIT |
| [setprototypeof](https://github.com/wesleytodd/setprototypeof) | 1.2.0 | ISC |
| [shebang-command](https://github.com/kevva/shebang-command) | 2.0.0 | MIT |
| [shebang-regex](https://github.com/sindresorhus/shebang-regex) | 3.0.0 | MIT |
| [side-channel-list](https://github.com/ljharb/side-channel-list) | 1.0.1 | MIT |
| [side-channel-map](https://github.com/ljharb/side-channel-map) | 1.0.1 | MIT |
| [side-channel-weakmap](https://github.com/ljharb/side-channel-weakmap) | 1.0.2 | MIT |
| [side-channel](https://github.com/ljharb/side-channel) | 1.1.1 | MIT |
| [statuses](https://github.com/jshttp/statuses) | 2.0.2 | MIT |
| [toidentifier](https://github.com/component/toidentifier) | 1.0.1 | MIT |
| [type-is](https://github.com/jshttp/type-is) | 2.1.0 | MIT |
| [unpipe](https://github.com/stream-utils/unpipe) | 1.0.0 | MIT |
| [vary](https://github.com/jshttp/vary) | 1.1.2 | MIT |
| [which](https://github.com/isaacs/node-which) | 2.0.2 | ISC |
| [wrappy](https://github.com/npm/wrappy) | 1.0.2 | ISC |
| [zod-to-json-schema](https://github.com/StefanTerdell/zod-to-json-schema) | 3.25.2 | ISC |
| [zod](https://github.com/colinhacks/zod) | 4.6.7 | MIT |

## 复查

维护者在 macOS arm64 执行 `npm ci`，用 `ACUT_FFMPEG` 和 `ACUT_FFPROBE` 指定上述原始输入的绝对路径，运行 `node tools/notices.cjs --check` 离线复核；不带参数则重建声明、npm 合订本和 Electron 许可。更换工具、编译选项或源码时须先重新核对和更新许可、指纹及配套源码。开发者本地修改后无需复用发行指纹。此检查不代替发布物核对或法律意见。
