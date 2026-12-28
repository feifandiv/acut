# Acut

[简体中文](README.zh.md) · [Website](https://feifan-life.cn/acut.html) · [Mac downloads and updates](https://github.com/feifandiv/acut/releases) · [Source](https://github.com/feifandiv/acut) · [MIT](LICENSE)

**A local video review desk for Apple silicon Macs.** Pause on a frame, draw over the problem and send an editor the exact shot and notes. When the next cut arrives, compare it with the marked original and decide what is resolved. Acut works without an AI connection; it does not turn a finished movie back into an editable timeline.

![Acut review desk with a frame, timeline and review notes. Sample data.](https://raw.githubusercontent.com/feifandiv/acut/main/docs/preview.jpg)

**Watch:** [First review · 22 seconds](desktop/demo/guide.mp4) · [Full workflow · 30 seconds](desktop/demo/overview.mp4). These silent demos were recorded in 1.0.4 and 1.0.5 respectively. The three screenshots show the 1.0.6 interface. All use sample data. The interface is in Simplified Chinese. In the app, open **设置 → 使用说明** for the videos and four stills.

## Install or update

Apple silicon (arm64) only. The 1.0.6 app bundle declares macOS 12.0 as its minimum. Testing was on macOS 26.5.1, not every release in between. There is no Intel Mac, Windows or browser edition.

1. Check [GitHub Releases](https://github.com/feifandiv/acut/releases) for a Mac archive. If no binary is listed, build from source below. The GitHub source ZIP is not an installer.
2. For 1.0.6, compare the output of `shasum -a 256 Acut-1.0.6-macOS-arm64.zip` with the checksum on that release. If it differs, stop. Unzip and move **Acut.app** to Applications.
3. This build is **ad hoc signed, not Developer ID signed or notarized**. If macOS cannot verify the developer, first check the origin and checksum. Only if you trust the download, try opening it once, then go to **System Settings → Privacy & Security → Open Anyway**. On Monterey, look under **System Preferences → Security & Privacy → General**. Do not disable system protections. If macOS reports malware or corruption, stop and report it.

Updates are manual. Back up your records and media, quit Acut, then replace the app with the new verified copy. If you move the app, copy the AI connection configuration again.

## Review in three steps

1. **Open a cut.** Choose **导入成片** or open a record from the review list. Space plays or pauses; the arrow keys step through frames.
2. **Point to the change.** Add a box, arrow, sketch or text. Press Enter to save. **字幕校对** edits the transcript, not the pixels of burned-in subtitles. Save a self-contained HTML report for a human editor or choose **交给 AI → 复制给 AI**. Copying does not send anything. Mark the handoff only after actually sharing it.
3. **Review the revision.** Import a new cut or sync replies with **同步 AI 回执**. Inspect the old image and new frame side by side or with the comparison slider. Confirm or return individual notes. Approving the whole cut does not resolve notes for you.

| Subtitle proofreading | Comparing cuts |
| --- | --- |
| ![Transcript and selected frame, using sample data](https://raw.githubusercontent.com/feifandiv/acut/main/docs/proof.jpg) | ![Comparison of two sample cuts](https://raw.githubusercontent.com/feifandiv/acut/main/docs/compare.jpg) |

## Connect an editing AI (optional)

Choose **设置 → AI 连接 → 复制给 AI 的连接说明**. If your client supports local MCP over standard input/output, merge the supplied `acut` entry into its `mcpServers` configuration and reload the client. The exact CLI and MCP settings are under **技术详情**. **本机可用** is a local self-test, not a guarantee that your client is connected. No separate editing skill is required. The client must have its own editing tools and access to the files on the same Mac.

After the movie is fully written, the client can invoke `acut_submit_review` with arguments like these. Replace the sample values with absolute paths in an existing local directory. No window opens automatically.

```json
{
  "project": "/path/to/sample/review.acut",
  "movie": "/path/to/sample/cut-01.mp4",
  "subtitles": "/path/to/sample/cut-01.srt",
  "requestId": "sample-01-001"
}
```

- For a first submission omit `base`. Save the returned `project` path (it can differ), `rev` and `round`. Supply this cut's SRT or VTT when available and check `subtitleCount` and `subtitleNotice`.
- For a revision, keep the original video, write a new file and reuse the returned project path. Read `acut_head` for the latest revision to use as `base` and `acut_annotations` for the original IDs. Send `replies` such as `[{"id":"R1","frame":48,"response":"Moved the title up"}]`, using the actual ID and zero-based frame in the new cut. If uncertain, use `clarify: true` with an explanation. The reviewer decides whether the fix is accepted.
- Use a fresh `requestId` per distinct submission. Retry lost responses with the **same ID and identical arguments**. If the revision changed, reread the record before submitting again.

## Local data and privacy

Review records, images and preferences are local. Acut does not automatically upload movies or notes. Back up the `.acut` file, its matching `.acut.review` directory and the source videos together. Local approval history, profile and proofreading edits also depend on the app's local user data. If files move, review the suggested locations in the list or select the archive folder. **文件与缓存** manages rebuildable previews, not evidence or saved reports.

Reports embed images. Handoff instructions and manifests can reveal paths, frames and notes. Check these before sharing. Only connect a trusted client: MCP can read and change local projects, and a client may send material to its own provider.

## Build and test

Use an Apple silicon Mac, **Node.js 24** with npm, Xcode Command Line Tools including Swift, and arm64 `ffmpeg` (with `libass` and `libx264`) and `ffprobe`. Node.js 20 lacks the required `node:sqlite`. Put both programs on `PATH` or set `ACUT_FFMPEG` and `ACUT_FFPROBE` to their absolute paths. The Mac app bundles both; end users do not need to install them. See [media build instructions](tools/media/README.md).

```sh
npm ci
export ACUT_HOME="$(mktemp -d)"
npm start -- --user-data-dir="$ACUT_HOME"   # isolated profile; quit before continuing
npm test
npm run smoke             # requires a graphical macOS session
npm run build:archive     # creates the app under dist/; does not install it
```

`node cli.cjs help submit_review` shows the accepted fields. `node mcp.cjs` starts the stdio server and waits for an MCP client. See [Contributing](CONTRIBUTING.md) for tests and the repository layout.

## Troubleshooting and feedback

- **Missing transcript?** Supply a timed file for this cut. Acut cannot infer subtitle text from a rendered frame.
- **Frame numbers differ?** The review clock uses the nearest supported fixed rate. For variable or fractional rates, check the image as well as the timestamp.
- **No new cut in the list?** Confirm the AI actually called the tool, check the returned path and verify the client and app use the same local user data. A successful connection alone does not submit a cut.

Use [Issues](https://github.com/feifandiv/acut/issues) for reproducible bugs and suggestions with sanitized examples. Without GitHub, open **设置 → 联系与反馈** or email [feifan8@agent.qq.com](mailto:feifan8@agent.qq.com). The default feedback form copies text locally; attach any redacted screenshots yourself. [Report security concerns privately](SECURITY.md).

## Licensing

Acut's own code is [MIT licensed](LICENSE) by feifandiv. That license does not relicense dependencies, bundled binaries or the author's contact QR code. Both standalone media programs use the same GPL-enabled FFmpeg build. Look for `Acut-1.0.6-media-source.tar.gz` alongside the Mac ZIP in the same release for the exact source archives, build and relinking instructions. Review [third-party notices](THIRD_PARTY_NOTICES.md) and [license texts](licenses/) before redistributing binaries. [Changelog](CHANGELOG.md).
