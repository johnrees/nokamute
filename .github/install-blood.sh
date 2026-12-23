#!/bin/sh
# Installs what CI needs to build and test: Blood, a recent LLVM, and the packages in package.lock.
set -eu
version=0.0.19

# Ubuntu's default Clang 18 is too old for Blood's WebAssembly output.
sudo apt-get update -qq
sudo apt-get install -y -qq clang-20 lld-20 binaryen

case "$(uname -m)" in
    x86_64) arch=x86_64 ;;
    aarch64) arch=arm64 ;;
    *) echo "no Blood release for $(uname -m)" >&2; exit 1 ;;
esac
archive="blood-$version-linux-$arch.tar.gz"
url="https://github.com/anomalyco/blood/releases/download/v$version"
download=$(mktemp -d)
(
    cd "$download"
    curl -fsSL -O "$url/$archive" -O "$url/SHA256SUMS.txt"
    grep "  $archive\$" SHA256SUMS.txt | sha256sum -c
)
mkdir -p ~/.local/blood
tar -xzf "$download/$archive" -C ~/.local/blood
printf '%s\n' "$HOME/.local/blood" /usr/lib/llvm-20/bin >> "$GITHUB_PATH"
~/.local/blood/blood pkg fetch
