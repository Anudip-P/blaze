#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "[Blaze] Installing dependencies..."
bun install --frozen-lockfile

echo "[Blaze] Building workspace packages..."
bun run build

echo "[Blaze] Cleaning previous Windows desktop release..."
rm -rf apps/desktop/release RELEASE/WIN

echo "[Blaze] Packing Windows build..."
if [ -z "${CSC_LINK:-}" ] && [ -z "${WIN_CSC_LINK:-}" ]; then
  export CSC_IDENTITY_AUTO_DISCOVERY=false
fi
bun run pack:win

echo "[Blaze] Organizing RELEASE/WIN..."
mkdir -p RELEASE/WIN

if [ -d "apps/desktop/release/Portable_win" ]; then
  mv "apps/desktop/release/Portable_win" "RELEASE/WIN/Portable_win"
elif [ -d "apps/desktop/release/win-unpacked" ]; then
  mv "apps/desktop/release/win-unpacked" "RELEASE/WIN/Portable_win"
fi

for f in apps/desktop/release/*.exe apps/desktop/release/*.zip; do
  [ -e "$f" ] || continue
  mv "$f" "RELEASE/WIN/"
done

echo "[Blaze] Windows build ready in RELEASE/WIN"
