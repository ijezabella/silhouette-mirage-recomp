#!/usr/bin/env bash
# Build the launcher for the OS you are running on (Linux -> AppImage + deb, macOS -> dmg).
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js LTS first: https://nodejs.org"; exit 1; }
npm install
npm test
case "$(uname -s)" in
  Linux)  npm run dist:linux ;;
  Darwin) npm run dist:mac ;;
  *) echo "Use build.bat on Windows."; exit 1 ;;
esac
echo "Done. Files are in ./dist"
