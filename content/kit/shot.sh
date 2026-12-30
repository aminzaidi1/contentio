#!/bin/bash
# usage: shot.sh in.html out.png  -> one 1080x1350 PNG
set -e
[ -f "$1" ] && [ -n "$2" ] || { echo "usage: shot.sh in.html out.png"; exit 1; }
chrome="$(command -v google-chrome || command -v chromium || echo /opt/pw-browsers/chromium)"
out="$(realpath -m "$2")"; mkdir -p "$(dirname "$out")"; rm -f "$out"
p=$(mktemp -d); trap 'rm -rf "$p"' EXIT
"$chrome" --headless --no-sandbox --hide-scrollbars --allow-file-access-from-files --user-data-dir="$p" \
  --force-device-scale-factor=1 --virtual-time-budget=4000 --window-size=1080,1350 \
  --screenshot="$out" "file://$(realpath "$1")" >/dev/null 2>&1 || true
[ -s "$out" ] || { echo "render failed: $1"; exit 1; }
echo "$out"
