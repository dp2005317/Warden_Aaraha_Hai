#!/bin/sh
# Render supplies PORT and the assigned HTTPS URL at runtime.
set -eu
: "${RENDER_EXTERNAL_URL:?Missing the public Render URL}"
export HOST="${HOST:-0.0.0.0}"
export INVITE_ORIGIN="${INVITE_ORIGIN:-$RENDER_EXTERNAL_URL}"
export ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-$INVITE_ORIGIN}"
exec node server/dist/index.js
