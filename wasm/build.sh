#!/bin/sh
# Builds wasm/pkg/, the package JavaScript imports.
# Needs blood and wasm-ld (brew install lld); uses wasm-opt (brew install binaryen) if present.
set -eu
cd "$(dirname "$0")/.."

out=wasm/pkg
rm -rf "$out"
mkdir -p "$out"

blood build wasm --target wasm32-unknown-unknown --emit cdylib -o "$out/nokamute_bg.wasm"

if command -v wasm-opt >/dev/null 2>&1; then
    # The features Blood's code uses: wasm-opt rejects the module unless they are named.
    wasm-opt -O3 --enable-bulk-memory --enable-simd --enable-sign-ext \
        --enable-nontrapping-float-to-int --enable-mutable-globals \
        "$out/nokamute_bg.wasm" -o "$out/nokamute_bg.wasm"
else
    echo "build.sh: wasm-opt not found, so the module is not optimized further" >&2
fi

cp wasm/js/nokamute.js wasm/js/nokamute.d.ts wasm/js/nokamute_bg.wasm.d.ts wasm/js/package.json \
    LICENSE.md "$out/"
echo "built $out: $(wc -c <"$out/nokamute_bg.wasm" | tr -d ' ') byte module"
