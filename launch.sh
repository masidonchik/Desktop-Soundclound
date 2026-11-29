#!/bin/sh
set -eu
app_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
if command -v electron >/dev/null 2>&1; then
  exec electron "$app_dir" "$@"
fi
exec /usr/lib/electron42/electron "$app_dir" "$@"
