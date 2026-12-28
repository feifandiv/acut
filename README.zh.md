# Acut · 本机审片台

[English](README.md) · [项目主页](https://feifan-life.cn/acut.html) · [下载 Mac 版与查看更新](https://github.com/feifandiv/acut/releases) · [GitHub 源码](https://github.com/feifandiv/acut) · [MIT 许可证](LICENSE)

**只支持 Apple 芯片 Mac。** 给剪辑师或剪辑 AI 提意见时，不必在对话里反复描述「第几秒、画面的哪一块」。在 Acut 里暂停，圈出问题，再把原图、标记和意见一起交给对方。改完拿回来，逐条对照、确认或打回。无需连接 AI 也能审片，Acut 不会把成片还原成可编辑的剪辑时间线。

![审片台：画面、时间线与右侧修改意见。示例界面，虚拟数据。](https://raw.githubusercontent.com/feifandiv/acut/main/docs/preview.jpg)

[基础操作 · 22 秒](desktop/demo/guide.mp4) · [完整流程速览 · 30 秒](desktop/demo/overview.mp4)　两段无声演示分别录制于 1.0.4 和 1.0.5，本文三张截图均为 1.0.6 实际界面，使用虚拟数据。软件界面为简体中文；打开「设置 → 使用说明」也可离线观看视频和四张步骤图。

## 安装与更新

仅支持 Apple 芯片（arm64）。1.0.6 应用包声明的最低系统为 macOS 12.0，实际测试环境为 macOS 26.5.1，未逐版验证。没有 Intel Mac、Windows 或网页版。

1. 到 [GitHub Releases](https://github.com/feifandiv/acut/releases) 查看 Mac 安装包。若尚无二进制附件，请按下方步骤从源码构建。GitHub 自动生成的源码 ZIP 不是安装包。
2. 对于 1.0.6，在下载目录运行 `shasum -a 256 Acut-1.0.6-macOS-arm64.zip`，与对应发布页的校验值逐字核对。不一致就停止。解压后将 **Acut.app** 拖进「应用程序」。
3. 当前构建**只有临时签名，未经 Developer ID 签名和 Apple 公证**。如系统无法验证开发者，先确认来源和校验值。仅在信任下载来源的前提下，尝试打开一次，再到「系统设置 → 隐私与安全性 → 仍要打开」。macOS Monterey 对应「系统偏好设置 → 安全性与隐私 → 通用」。不要关闭系统安全保护。如系统提示恶意软件或文件损坏，请停止并反馈。

软件不自动更新。更新前备份记录和素材，退出 Acut，再用已核验的新版本替换旧应用。若移动了应用位置，需重新复制 AI 连接配置。

## 三步审片

1. **打开片子。** 点「导入成片」，或打开审片列表里的记录。空格播放或暂停，左右方向键逐帧查看。
2. **指出问题。** 画框、箭头、笔迹，或写一句意见，按 Enter 保存。「字幕校对」只改文字稿，不修改已经烧录到画面上的字幕。给人看可另存带图的 HTML 报告；给 AI 则点「交给 AI → 复制给 AI」，把内容发给对方。复制不会自动发送，实际发出后再标记已交接。
3. **核对修改。** 导入修改后的成片，或点「同步 AI 回执」。并排查看原图和当前帧，也可以拖动滑块对比。每条意见可确认解决或打回；通过整片不会替你确认所有批注。

| 字幕逐句校对 | 修改前后对照 |
| --- | --- |
| ![字幕与对应画面，虚拟数据](https://raw.githubusercontent.com/feifandiv/acut/main/docs/proof.jpg) | ![两版画面对照，虚拟数据](https://raw.githubusercontent.com/feifandiv/acut/main/docs/compare.jpg) |

## 连接剪辑 AI（可选）

打开「设置 → AI 连接 → 复制给 AI 的连接说明」。若客户端支持本机 MCP 标准输入输出模式，在它的 `mcpServers` 配置中合并 `acut` 项，再重新加载客户端。展开「技术详情」可分别复制 CLI 命令和 MCP 配置。「本机可用」表示 Acut 的本地自检通过，不代表客户端已连接。交审不需要专用剪辑技能，AI 仍须有自己的剪辑工具，并能访问同一台 Mac 上的文件。

成片写完后，让 AI 调用 `acut_submit_review`。以下是示例参数，请替换成已有本机目录下的绝对路径。交审只登记到列表，不会自动开窗。

```json
{
  "project": "/path/to/sample/review.acut",
  "movie": "/path/to/sample/cut-01.mp4",
  "subtitles": "/path/to/sample/cut-01.srt",
  "requestId": "sample-01-001"
}
```

- 首次交审不传 `base`。记下回执里的实际 `project` 路径、`rev` 和 `round`，重名时以回执为准。有字幕时带本版 SRT 或 VTT，核对 `subtitleCount` 和 `subtitleNotice`。
- 改片时另存视频，保留原片。使用回执里的记录路径，调用 `acut_head` 取最新修订作为 `base`，用 `acut_annotations` 取得原批注编号。逐条传 `replies`，例如 `[{"id":"R1","frame":48,"response":"标题已上移"}]`，编号以原批注为准，帧号从新片的第 0 帧起算。位置不确定就传 `clarify: true` 并说明原因，是否解决由审片人决定。
- 每次新交审使用新的 `requestId`。如果只是没收到回执，用**同一编号和完全相同的参数**重试。修订已变化时，先重新读取并核对，再发起新请求。

## 本地数据与隐私

审片记录、证据和偏好保存在本机，Acut 不会自动上传成片或批注。备份时一起保留 `.acut` 记录、同名 `.acut.review` 目录和源视频。整片审批历史、本机资料和校对改稿还依赖本地应用数据。搬迁后在列表核对新地址，或选择归档目录查找。「文件与缓存」只管理可重建的预览，不清理审片证据和另存的报告。

报告内嵌截图，交接指令和清单可能包含路径、画面和批注。请先检查再分享。只连接可信客户端：MCP 可以读取和修改本机记录，外部客户端也可能把资料发给它使用的模型服务。

## 从源码运行和构建

准备 Apple 芯片 Mac、**Node.js 24** 和 npm、带 Swift 的 Xcode 命令行工具，以及 arm64 的 `ffmpeg`（启用 `libass` 和 `libx264`）和 `ffprobe`。Node.js 20 缺少必需的 `node:sqlite`。将两个工具放入 `PATH`，或分别设置 `ACUT_FFMPEG`、`ACUT_FFPROBE` 为可执行文件的绝对路径。也可按[媒体工具构建说明](tools/media/README.md)自行编译。直接下载 Mac 应用则已自带这两个工具，无需另装。

```sh
npm ci
export ACUT_HOME="$(mktemp -d)"
npm start -- --user-data-dir="$ACUT_HOME"   # 隔离运行，退出后再测试
npm test
npm run smoke             # 需要 macOS 图形会话
npm run build:archive     # 仅在 dist/ 下构建，不替换已安装的应用
```

`node cli.cjs help submit_review` 可查看交审参数。`node mcp.cjs` 启动标准输入输出服务并等待客户端连接。测试方法与目录结构见[贡献说明](CONTRIBUTING.md)。

## 常见问题与反馈

- **没有字幕？** 提供和当前成片匹配的带时间字幕稿。Acut 不从视频画面识别字幕。
- **帧号与原片不一致？** 审片采用最接近的受支持固定帧率。遇到可变或分数帧率时，请结合画面和时间核对。
- **列表没收到新片？** 核实 AI 是否实际调用交审工具、回执指向哪份记录，以及客户端和软件是否使用同一份本机数据。仅连接不会触发交审。

可公开复现的问题与建议请用脱敏示例提交到 [GitHub Issues](https://github.com/feifandiv/acut/issues)。不用 GitHub 也可通过「设置 → 联系与反馈」或 [feifan8@agent.qq.com](mailto:feifan8@agent.qq.com) 联系作者。默认反馈表只在本机复制文字，截图需遮挡隐私后另附。[安全问题请私下报告](SECURITY.md)。

## 许可

Acut 自研代码由 feifandiv 按 [MIT](LICENSE) 授权。该许可不覆盖第三方依赖、随包二进制或作者联系二维码。独立运行的 FFmpeg 和 ffprobe 均来自同一套启用 GPL 的构建。对应原始源码、构建与重新链接说明随 Mac 安装包在同一版本页提供，文件名为 `Acut-1.0.6-media-source.tar.gz`，不是 GitHub 自动生成的 Acut 源码包。再分发前请查看[第三方声明](THIRD_PARTY_NOTICES.md)和[许可文本](licenses/)。[版本记录](CHANGELOG.md)。
