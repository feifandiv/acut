# Acut 1.0.6 · 第三方声明 / Third-party notices

本清单对应 macOS arm64 本机候选。Acut 的 [MIT 许可](LICENSE) 仅适用于自研代码。第三方组件受各自许可约束；保留其版权、授权与免责条款。

**此候选不用于公开分发。** 尚未取得和核验下列媒体程序的完整对应源码。上游源码链接不等于这两个二进制的完整对应源码，也不是书面供源承诺。此清单不替代法律意见。

**Local candidate only.** The MIT license for Acut does not cover third-party components. Do not publish this binary bundle before verifying and providing complete corresponding source and the required notices.

## 独立媒体程序

Acut 通过子进程调用两个命令行程序。下列版本、版权、配置和库版本来自各自的 `-version`，只隐去构建机的安装前缀；许可按 `-hide_banner -L` 核对。摘要对应 Acut 签名前的输入文件，不是签名后文件或压缩包的摘要。

### FFmpeg 7.1 · GPL-2.0-or-later

- 来源：[imageio-ffmpeg 0.6.0](https://pypi.org/project/imageio-ffmpeg/0.6.0/) 中的 `ffmpeg-macos-aarch64-v7.1`，打包为 `Contents/Resources/ffmpeg`。没有打包其 Python 代码；[来源包的 BSD-2-Clause 声明](licenses/imageio-ffmpeg-BSD.txt) 不覆盖 FFmpeg。
- [GPL v2 正文](licenses/GPL-2.0.txt) · [FFmpeg n7.1](https://github.com/FFmpeg/FFmpeg/tree/n7.1) · [上游源码归档](https://ffmpeg.org/releases/ffmpeg-7.1.tar.xz)。该构建启用了 `--enable-gpl`，不能按默认 LGPL 构建处理。

签名前 SHA-256：`6d175a4743ca50256e89a8cdd731100f9cee33bd79aeea46894d209410dc6617`

```text
ffmpeg version 7.1 Copyright (c) 2000-2024 the FFmpeg developers
built with Apple clang version 13.1.6 (clang-1316.0.21.2.5)
configuration: --prefix=<build-prefix> --extra-cflags=-fno-stack-check --arch=arm64 --cc=/usr/bin/clang --enable-gpl --enable-libvmaf --enable-libopenjpeg --enable-libopus --enable-libmp3lame --enable-libx264 --enable-libx265 --enable-libvpx --enable-libwebp --enable-libass --enable-libfreetype --enable-fontconfig --enable-libtheora --enable-libvorbis --enable-libsnappy --enable-libaom --enable-libvidstab --enable-libzimg --enable-libsvtav1 --enable-libharfbuzz --enable-libkvazaar --pkg-config-flags=--static --enable-ffplay --enable-postproc --enable-neon --enable-runtime-cpudetect --disable-indev=qtkit --disable-indev=x11grab_xcb
libavutil      59. 39.100 / 59. 39.100
libavcodec     61. 19.100 / 61. 19.100
libavformat    61.  7.100 / 61.  7.100
libavdevice    61.  3.100 / 61.  3.100
libavfilter    10.  4.100 / 10.  4.100
libswscale      8.  3.100 /  8.  3.100
libswresample   5.  3.100 /  5.  3.100
libpostproc    58.  3.100 / 58.  3.100
```

### ffprobe n4.4.1 · LGPL-2.1-or-later

- 来源：[Honeyside 的 @ffprobe-installer/darwin-arm64 5.0.1](https://www.npmjs.com/package/@ffprobe-installer/darwin-arm64/v/5.0.1)。安装包元数据标记为 LGPL-2.1，未附许可文本；应用中的文件位于 `Contents/Resources/app/node_modules/@ffprobe-installer/darwin-arm64/ffprobe`。
- [LGPL v2.1 正文](licenses/LGPL-2.1.txt) · [FFmpeg n4.4.1](https://github.com/FFmpeg/FFmpeg/tree/n4.4.1) · [上游源码归档](https://ffmpeg.org/releases/ffmpeg-4.4.1.tar.xz)。程序自报的 configuration 为空，不能据此确认完整构建选项。

签名前 SHA-256：`c846d5db9d3b5bc33f987725e21f3ea14953931221c191575918e907ad6c18ff`

```text
ffprobe version n4.4.1 Copyright (c) 2007-2021 the FFmpeg developers
built with Apple clang version 13.0.0 (clang-1300.0.29.30)
configuration:
libavutil      56. 70.100 / 56. 70.100
libavcodec     58.134.100 / 58.134.100
libavformat    58. 76.100 / 58. 76.100
libavdevice    58. 13.100 / 58. 13.100
libavfilter     7.110.100 /  7.110.100
libswscale      5.  9.100 /  5.  9.100
libswresample   3.  9.100 /  3.  9.100
```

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

- [Electron 40.10.6](https://github.com/electron/electron/releases/tag/v40.10.6)：Electron contributors、GitHub Inc.，[MIT 正文](licenses/Electron-LICENSE)。
- [Node.js 24.15.0](https://github.com/nodejs/node/tree/v24.15.0)：Node.js contributors 等，[MIT 与内含组件声明](licenses/Node-LICENSE)。此处为 Electron 内嵌版本，不是开发机的 Node.js。
- [Chromium 144.0.7559.236](https://www.chromium.org/) 及其他内嵌组件：按各自许可。Electron 原始声明在开发目录 `node_modules/electron/dist/LICENSES.chromium.html`，打包时复制到 `Contents/Resources/app/licenses/LICENSES.chromium.html`；不另存入源码仓库。SHA-256：`99c4b8b4f39dc4393b880d315c878955993c7cebf754e604717682cfdfca285a`。

## 图标、演示与字体

- 界面图标：[Lucide](https://github.com/lucide-icons/lucide)（ISC，Lucide Contributors，见下方合订本），部分源自 Cole Bemis 的 [Feather](https://github.com/feathericons/feather)（[MIT 正文](licenses/Feather-MIT.txt)）。
- Acut 标志与应用图标由项目自制。教程视频、步骤图及说明截图使用作者制作的示例；测试图为合成几何图。微信二维码仅供联系作者，不能据此冒用其身份。自研代码的 MIT 声明不授予第三方标识、联系方式或素材的额外权利。
- 界面调用系统字体，不分发系统字体文件。新增素材或更换依赖时需重新核实来源与授权。

## npm 生产依赖

按锁文件与已安装包核对 97 个实例，合并同名、同版本且声明相同的条目后共 94 项。[版权和许可原文合订本](licenses/runtime.txt) 按包名、版本列出；ffprobe 的正文单列于上文。仅用于构建、格式化或测试的工具不作为随包依赖列入。

| 项目 | 版本 | 包声明许可 |
| --- | --- | --- |
| [@ffprobe-installer/darwin-arm64](https://www.npmjs.com/package/@ffprobe-installer/darwin-arm64/v/5.0.1) | 5.0.1 | LGPL-2.1 |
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

在 macOS arm64 执行 `npm ci` 并选择与候选相同的 FFmpeg 后，用 `node tools/notices.cjs --check` 离线核查，用 `node tools/notices.cjs` 重建清单、合订本和 Electron 声明。若二进制不同，需先重新核实并更新生成脚本中的来源和证据。校验通过只表示清单与输入相符，不表示已具备公开分发条件。
