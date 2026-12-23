#!/bin/sh
# Builds the Ultra toolchain from a pinned commit of its main branch, which has what no release has yet: the
# released v0.83.0 compiler builds the commit's compiler, which builds itself again and then `ultra`.
# For Linux. `sh .github/install-ultra.sh [DIR]` installs under DIR, ~/.local/ultra by default.
set -eu
commit=10107db1f696972cc904942cfebf692a0ebe8c76
upstream=https://github.com/leostera/ultralang

case "$(uname -sm)" in
    "Linux x86_64") seed=ultrac-linux-x86_64 sha=9ca8a02eb040202811ccba2cbb112cee3261f823265a2fc129e5600a5120b87b ;;
    "Linux aarch64") seed=ultrac-linux-arm64 sha=5b0a3d6008ad9a31329413af59821541761b7dd4178555d7cdc480dcad011e85 ;;
    *) echo "install-ultra.sh: no seed compiler for $(uname -sm)" >&2; exit 1 ;;
esac

# Each commit has a directory to itself, so it is safe to start it over.
dir=${1:-$HOME/.local/ultra}/$commit
rm -rf "$dir"
mkdir -p "$dir"/src "$dir"/bin
dir=$(cd "$dir" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

curl -fsSL -o "$work/seed" "$upstream/releases/download/v0.83.0/$seed"
echo "$sha  $work/seed" | sha256sum -c -
chmod +x "$work/seed"
curl -fsSL -o "$work/source.tar.gz" "$upstream/archive/$commit.tar.gz"
tar -xzf "$work/source.tar.gz" -C "$dir/src" --strip-components=1

cd "$dir/src"
"$work/seed" build --native examples/ultrac/main.ultra -o "$work/ultrac" --lib-dir lib
"$work/ultrac" build --native examples/ultrac/main.ultra -o "$dir/bin/ultrac" --lib-dir lib
"$dir/bin/ultrac" build --native examples/ultra/main.ultra -o "$dir/bin/ultra" --lib-dir lib

if [ -n "${GITHUB_PATH:-}" ]; then
    echo "$dir/bin" >>"$GITHUB_PATH"
    echo "ULTRA_LIB_PATH=$dir/src/lib" >>"$GITHUB_ENV"
else
    echo "installed. Add to your shell:"
    echo "  export PATH=\"$dir/bin:\$PATH\" ULTRA_LIB_PATH=\"$dir/src/lib\""
fi
