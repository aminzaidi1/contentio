#!/bin/bash
# usage: pdf.sh in.html out.pdf  -> Letter PDF with working links. Set page size and margins in the HTML's @page.
set -e
[ -f "$1" ] && [ -n "$2" ] || { echo "usage: pdf.sh in.html out.pdf"; exit 1; }
chrome="$(command -v google-chrome || command -v chromium || echo /opt/pw-browsers/chromium)"
out="$(realpath -m "$2")"; mkdir -p "$(dirname "$out")"; rm -f "$out"
p=$(mktemp -d); trap 'rm -rf "$p"' EXIT
"$chrome" --headless --no-sandbox --allow-file-access-from-files --user-data-dir="$p" --virtual-time-budget=4000 \
  --no-pdf-header-footer --print-to-pdf="$out" "file://$(realpath "$1")" >/dev/null 2>&1 || true
[ -s "$out" ] || { echo "PDF failed: $1"; exit 1; }
echo "$out"
