#!/bin/bash
# Build both standalone programs from the exact source archives supplied alongside Acut.
set -euo pipefail
export LC_ALL=C MACOSX_DEPLOYMENT_TARGET=12.0 ZERO_AR_DATE=1
[[ $(uname -sm) == 'Darwin arm64' ]] || { echo 'Requires an Apple silicon Mac' >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd -P)
src=${1:-$here/upstream}
out=${2:-$here/output}
[[ ! -e "$out" ]] || { echo 'Choose a new output directory' >&2; exit 1; }
jobs=${JOBS:-6}
meson=$(command -v meson)
ninja=$(command -v ninja)
export PATH="$(dirname "$meson"):$(dirname "$ninja"):/usr/bin:/bin:/usr/sbin:/sbin"
unset CPATH CPLUS_INCLUDE_PATH C_INCLUDE_PATH LIBRARY_PATH CMAKE_PREFIX_PATH LDFLAGS CPPFLAGS CXXFLAGS CFLAGS SDKROOT PKG_CONFIG_SYSROOT_DIR
work=$(mktemp -d /private/tmp/acut-media.XXXXXXXX)
echo "Build tree: $work"
prefix="$work/prefix"
export CC=clang CXX=clang++ PKG_CONFIG_PATH='' PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig" PKG_CONFIG="$prefix/bin/pkgconf"
# pkgconf's own prefix is not a system search path for Apple Clang.
export PKG_CONFIG_ALLOW_SYSTEM_CFLAGS=1 PKG_CONFIG_ALLOW_SYSTEM_LIBS=1
export CFLAGS="-ffile-prefix-map=$work=." CXXFLAGS="-ffile-prefix-map=$work=."
export PATH="$prefix/bin:$PATH"
while read -r sha url || [[ -n ${sha:-} ]]; do
  file="$src/${url##*/}"
  [[ -f "$file" && ! -L "$file" && $(shasum -a 256 "$file" | cut -d ' ' -f1) == "$sha" ]] || { echo "Missing or incorrect source: $file" >&2; exit 1; }
  tar -xf "$file" -C "$work"
done < "$here/sources.lock"
build_meson() {
  local name=$1; shift
  echo "Building $name"
  "$meson" setup "$work/$name-build" "$work/$name" --prefix="$prefix" --libdir=lib --buildtype=release --default-library=static --wrap-mode=nodownload -Dauto_features=disabled "$@"
  "$ninja" -C "$work/$name-build" -j "$jobs" install
}
(cd "$work/pkgconf-2.3.0" && ./configure --prefix="$prefix" --disable-shared --enable-static && make -j "$jobs" && make install)
[[ -e "$prefix/bin/pkg-config" ]] || ln -s pkgconf "$prefix/bin/pkg-config"
(cd "$work/x264-b35605ace3ddf7c1a5d67a2eb553f034aef41d55" && ./configure --prefix="$prefix" --enable-static --disable-cli --disable-opencl --enable-pic && make -j "$jobs" && make install)
build_meson freetype-2.14.3 -Dzlib=system -Dharfbuzz=disabled -Dmmap=enabled
build_meson fribidi-1.0.18 -Dbin=false -Ddocs=false -Dtests=false
build_meson harfbuzz-15.2.0 -Dfreetype=enabled -Dtests=disabled -Dutilities=disabled -Dsubset=disabled -Dgpu=disabled -Draster=disabled -Dvector=disabled
build_meson libass-0.17.5 -Dcoretext=enabled -Dasm=enabled
"$PKG_CONFIG" --static --libs libass x264
(
  cd "$work/ffmpeg-7.1.6"
  ./configure --prefix=/usr/local --arch=arm64 --cc=clang --disable-autodetect --disable-shared --enable-static \
    --disable-debug --disable-doc --disable-ffplay --disable-network --disable-indevs --enable-indev=lavfi --disable-outdevs \
    --enable-gpl --enable-libx264 --enable-libass --enable-zlib --enable-bzlib --enable-iconv \
    --enable-audiotoolbox --enable-videotoolbox --pkg-config-flags=--static --extra-libs=-lc++
  make -j "$jobs" ffmpeg ffprobe
)
mkdir -p "$out/bin"
for tool in ffmpeg ffprobe; do
  exe="$out/bin/$tool"
  install -m 755 "$work/ffmpeg-7.1.6/$tool" "$exe"
  codesign --force --sign - --timestamp=none "$exe"
  codesign --verify --strict "$exe"
  [[ $(lipo -archs "$exe") == arm64 ]]
  otool -L "$exe" | awk 'NR > 1 && $1 !~ /^\/(System\/Library|usr\/lib)\// {print "Unexpected library: " $1; exit 1}'
  "$exe" -version
  shasum -a 256 "$exe"
done
