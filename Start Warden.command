#!/bin/zsh
# Double-click on macOS, or run from a terminal.
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo 'Install Node.js 22.12 or newer with npm before starting Warden.'
  read -r "?Press Return to close."
  exit 1
fi
if [[ ! -d node_modules ]]; then
  npm ci
fi
if [[ ! -f server/dist/index.js || ! -f client/dist/index.html ]]; then
  npm run build
fi
echo 'Open the local address printed below. Keep this window open while playing.'
npm start
