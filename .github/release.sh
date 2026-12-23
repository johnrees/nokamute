#!/bin/sh
# Builds the archives that a release publishes.
set -eu
rm -f nokamute nokamute_linux_amd64.tar.gz nokamute_wasm32.zip
ultra build cli/main.ultra -o nokamute
tar czf nokamute_linux_amd64.tar.gz --owner=0 --group=0 nokamute
sh wasm/build.sh
zip -j nokamute_wasm32.zip wasm/pkg/*
