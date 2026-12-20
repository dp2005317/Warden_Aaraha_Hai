#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export HOST=127.0.0.1 PORT=5173
export INVITE_ORIGIN="http://localhost:5173"
export ALLOWED_ORIGINS="http://localhost:5173,http://127.0.0.1:5173"
if /usr/bin/curl -fsS --max-time 2 "$INVITE_ORIGIN/" 2>/dev/null | /usr/bin/grep -q 'WARDEN AA RAHA HAI!'; then
  echo "Warden is already running at $INVITE_ORIGIN/"
  exit 0
fi
exec ./Start\ Warden.command
