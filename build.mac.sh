#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "[Blaze] Installing dependencies..."
bun install --frozen-lockfile

echo "[Blaze] Building workspace packages..."
bun run build

echo "[Blaze] Cleaning previous macOS desktop release..."
rm -rf apps/desktop/release RELEASE/MAC

echo "[Blaze] Packing macOS build..."
bun run pack:mac

echo "[Blaze] Organizing RELEASE/MAC..."
mkdir -p RELEASE/MAC

if [ -d "apps/desktop/release/Portable_mac" ]; then
  mv "apps/desktop/release/Portable_mac" "RELEASE/MAC/Portable_mac"
else
  for d in apps/desktop/release/mac apps/desktop/release/mac-arm64 apps/desktop/release/mac-universal; do
    if [ -d "$d" ]; then
      mv "$d" "RELEASE/MAC/Portable_mac"
      break
    fi
  done
fi

for f in apps/desktop/release/*.dmg apps/desktop/release/*.zip; do
  [ -e "$f" ] || continue
  mv "$f" "RELEASE/MAC/"
done

echo "[Blaze] macOS build ready in RELEASE/MAC"
