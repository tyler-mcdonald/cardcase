#!/bin/sh
set -eu

PREVIEW_PASSWORD_HASH="$(printf '%s\n' "$PREVIEW_PASSWORD" | caddy hash-password)"
export PREVIEW_PASSWORD_HASH
unset PREVIEW_PASSWORD
exec caddy run --config /preview/Caddyfile --adapter caddyfile
