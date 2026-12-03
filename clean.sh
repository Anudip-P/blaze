#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "[Blaze] Cleaning node_modules..."
find "$ROOT_DIR" -name "node_modules" -type d -prune -exec rm -rf {} +

echo "[Blaze] Cleaning Next.js & TypeScript caches..."
rm -rf "$ROOT_DIR/packages/ui/.next" "$ROOT_DIR/packages/ui/out"
find "$ROOT_DIR" -name "*.tsbuildinfo" -type f -delete

echo "[Blaze] Cleaning package dist directories..."
for pkg_dist in "$ROOT_DIR"/packages/*/dist "$ROOT_DIR"/apps/*/dist; do
  [ -e "$pkg_dist" ] && rm -rf "$pkg_dist"
done

echo "[Blaze] Cleaning desktop core resources & release artifacts..."
rm -rf "$ROOT_DIR/apps/desktop/resources/core"
rm -rf "$ROOT_DIR/apps/desktop/release"
rm -rf "$ROOT_DIR/RELEASE"

echo "[Blaze] Clean complete."
