#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

TARGET="${1:-auto}"

if [ "$TARGET" = "auto" ]; then
  case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*) TARGET="win" ;;
    Darwin*) TARGET="mac" ;;
    Linux*) TARGET="linux" ;;
    *)
      echo "Unsupported OS: $(uname -s). Pass win, mac, or linux."
      exit 1
      ;;
  esac
fi

case "$TARGET" in
  win)   exec bash "$ROOT_DIR/build.win.sh" ;;
  mac)   exec bash "$ROOT_DIR/build.mac.sh" ;;
  linux) exec bash "$ROOT_DIR/build.linux.sh" ;;
  all)
    bash "$ROOT_DIR/build.win.sh"
    bash "$ROOT_DIR/build.mac.sh"
    bash "$ROOT_DIR/build.linux.sh"
    ;;
  *)
    echo "Usage: ./build.sh [win|mac|linux|all]"
    exit 1
    ;;
esac
