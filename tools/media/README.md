# Rebuilding the two media programs / 重建媒体工具

The app invokes **ffmpeg** and **ffprobe** as separate command-line programs. Both are built from the same FFmpeg source with GPL enabled. The matching media source archive is named `Acut-1.0.6-media-source.tar.gz`. It is a companion to the Mac ZIP, not GitHub's automatic archive of the Acut repository. This document does not indicate that a release is live.

两个程序均启用 GPL。每次发布须把上述媒体源码包与安装包、SHA256SUMS 放在同一下载页，同时开放下载。源码包顶层有本说明、`sources.lock`、`build.sh` 和 `upstream/` 下七份原始归档；后者为 FFmpeg、x264、FreeType、FriBidi、HarfBuzz、libass 和仅构建时使用的 pkgconf。未对上游源文件打补丁。各自的许可证、声明和生成脚本在原归档中保留。Acut 的 MIT 不覆盖这些代码。

## Build / 构建

Use a native Apple silicon Mac with Xcode Command Line Tools (Apple Clang, SDK, make, Perl), Python 3.9+ and the tools below. Start inside the extracted **media source** folder. The same script in the Git repository also works if you supply the seven source archives in a directory named `upstream/`. Verify the downloaded archive against `SHA256SUMS` first. The build itself does not fetch source or install into system directories.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install meson==1.7.2 ninja==1.11.1.4
bash build.sh "$PWD/upstream" "$PWD/output"
export ACUT_FFMPEG="$PWD/output/bin/ffmpeg"
export ACUT_FFPROBE="$PWD/output/bin/ffprobe"
"$ACUT_FFMPEG" -version
"$ACUT_FFPROBE" -version
```

脚本校验每个输入、打印临时构建目录、编译并在指定的新目录下产生 `bin/ffmpeg` 和 `bin/ffprobe`。可用 `JOBS=4` 调整并行度。macOS 系统库和 SDK 不随包分发。构建目录保留了目标文件和生成配置，便于检查、调试和重新链接。不同 SDK、编译器或签名可能产生不同的二进制摘要。

## Modify and relink / 修改及重新链接

You may modify the libraries, debug changes (including reverse engineering for debugging such changes) and rebuild the executables. For example, unpack FriBidi, edit it and repack its top-level directory under the original archive name **in a separate working copy**. Update its SHA-256 in that copy of `sources.lock` (`shasum -a 256`), adjust `build.sh` as needed and run it again with a new output directory. This rebuilds the library and relinks the programs that use it. These integrity checks are editable; there is no proprietary signing key requirement.

在独立副本解开需修改的库，改完按原目录结构重新打包，替换副本中对应归档，并用 `shasum -a 256` 计算摘要，更新副本的 `sources.lock`。可修改脚本或配置，重新执行时指定一个新输出目录。保留原件以便对照。允许为调试这些更改进行逆向工程。

For a local app build, export the two absolute paths as above, switch to the Acut source checkout, run `npm ci`, `npm test` and `npm run build:archive` **without** `ACUT_PUBLIC`. This embeds both replacement executables and ad hoc signs the app. The public-candidate notice check is for the distributor's exact inputs, not a restriction on local modifications. Do not overwrite your installed app. If you redistribute a modified version, update the notices and provide its own exact corresponding source and rebuild materials under the applicable terms.

本机使用修改版时，指定上面两个新工具的绝对路径，到 Acut 源码目录运行上述命令即可重建和临时签名。不要覆盖日常版。若再次分发，需同步更新许可声明，按适用条款随附对应源码和构建材料。
