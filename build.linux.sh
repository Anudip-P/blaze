#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "[Blaze] Installing dependencies..."
bun install --frozen-lockfile

echo "[Blaze] Building workspace packages..."
bun run build

echo "[Blaze] Cleaning previous Linux desktop release..."
rm -rf apps/desktop/release RELEASE/LINUX

echo "[Blaze] Packing Linux build..."
bun run pack:linux

echo "[Blaze] Organizing RELEASE/LINUX..."
mkdir -p RELEASE/LINUX

if [ -d "apps/desktop/release/Portable_linux" ]; then
  mv "apps/desktop/release/Portable_linux" "RELEASE/LINUX/Portable_linux"
elif [ -d "apps/desktop/release/linux-unpacked" ]; then
  mv "apps/desktop/release/linux-unpacked" "RELEASE/LINUX/Portable_linux"
fi

for f in apps/desktop/release/*.AppImage apps/desktop/release/*.deb apps/desktop/release/*.tar.gz apps/desktop/release/*.zip; do
  [ -e "$f" ] || continue
  mv "$f" "RELEASE/LINUX/"
done

echo "[Blaze] Linux build ready in RELEASE/LINUX"
