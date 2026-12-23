#!/bin/sh
# Builds wasm/pkg/, the package JavaScript imports.
# Needs ultrac on PATH and ULTRA_LIB_PATH set; uses wasm-opt (from binaryen) if present.
set -eu
cd "$(dirname "$0")/.."

out=wasm/pkg
rm -rf "$out"
mkdir -p "$out"

# `ultra build` can't leave out the copy of the source that it embeds, so this is `ultrac`.
ultrac build --target wasi --strip wasm/main.ultra -o "$out/nokamute_bg.wasm"

if command -v wasm-opt >/dev/null 2>&1; then
    wasm-opt -O3 "$out/nokamute_bg.wasm" -o "$out/nokamute_bg.wasm"
else
    echo "build.sh: wasm-opt not found, so the search will be slower" >&2
fi

cp wasm/js/nokamute.js wasm/js/nokamute.d.ts wasm/js/nokamute_bg.wasm.d.ts wasm/js/package.json \
    LICENSE.md "$out/"
echo "built $out: $(wc -c <"$out/nokamute_bg.wasm" | tr -d ' ') byte module"
