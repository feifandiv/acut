# 参与 Acut · Contributing

可用中文或英文交流。欢迎提交可复现的问题、功能建议、文档订正和小范围修复。请先查找[已有问题](https://github.com/feifandiv/acut/issues)。安全问题请[私下报告](SECURITY.md)。

## 本机开发

使用 Apple 芯片 Mac、原生 arm64 的 Node.js 24 和 npm。Node.js 20 没有 `node:sqlite`，无法运行本项目。另需带 Swift 的 Xcode 命令行工具、启用 `libass`、`libx264` 的 arm64 FFmpeg 和同架构的 ffprobe。若在 `PATH` 中找不到它们，设置 `ACUT_FFMPEG`、`ACUT_FFPROBE` 为各自的绝对路径。两者都可[从源码重建](tools/media/README.md)。

```sh
npm ci
export ACUT_HOME="$(mktemp -d)"
npm start -- --user-data-dir="$ACUT_HOME"   # 隔离应用和 Electron 资料，退出后再测试
npm test                            # 自动化测试
npm run smoke                       # 需要图形会话
npm run build:archive               # 构建本地应用，不安装、不发布
```

运行示例只用合成素材。临时目录不保护你主动选择的真实文件。公开源码中的 `npm run build` 同样仅构建，1.0.6 输出位置为 `dist/1.0.6/Acut-darwin-arm64/Acut.app`。默认构建不显示尚未开放的外部入口。维护者可用 `ACUT_PUBLIC=1 ACUT_DIST_DIR=dist/1.0.6/release-1 npm run build:archive` 创建带入口、强制校验声明的发布候选，目标须为空。正式发布时须一起提供匹配的媒体源码、[第三方声明](THIRD_PARTY_NOTICES.md)、许可文本和校验值，不单独上传安装包。

## 提交前

- `desktop/` 是 Electron 界面与本机桥接，`engine/` 处理审片、媒体与版本。`cli.cjs` 和 `mcp.cjs` 共用外部接口定义。`test/` 放测试，`tools/` 放构建和检查工具。
- 沿用所在文件的风格：两空格缩进，JavaScript 用单引号、通常不写分号，Node 模块用 CommonJS。不要顺手格式化不相关文件。
- 从 `main` 新开分支，一次 PR 只处理一个问题。说明为什么改、改了什么、怎样验证，并列出未运行的检查。改行为时补最小回归测试；涉及资料格式时说明旧记录如何读取和恢复。较大的变更请先讨论。
- 界面改动可附脱敏截图。不要提交真实片名、私人路径、头像、联系方式、凭据、工程、报告、缓存或安装包。只提交你有权提供的内容，新增依赖应注明来源和许可。

English: Use the [build instructions](README.md) on an Apple silicon Mac. Work from `main`, keep one change per PR, follow the surrounding style and include the reason, tests run and recovery notes for data changes. Use synthetic fixtures only. Report security issues [privately](SECURITY.md).
