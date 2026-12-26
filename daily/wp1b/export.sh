#!/usr/bin/env bash
# Chép đúng những gì được phép sang kho english-os-daily. Dùng: export.sh <thư_mục_kho_đích>
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"; dst="${1:?thiếu thư mục đích}"
mkdir -p "$dst/.github/workflows"
for f in package.json .gitignore README.md src config test tools; do cp -R "$src/$f" "$dst/"; done
cp "$src/wp1b/daily.yml" "$dst/.github/workflows/daily.yml"
