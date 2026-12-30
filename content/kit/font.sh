#!/bin/bash
# usage: font.sh "Family Name" "400;700"  -> downloads the font, prints @font-face CSS
# The paths work from any folder three levels below content/, such as batches/batch-06/p01/
set -e
[ -n "$1" ] || { echo "usage: font.sh \"Family\" \"400;700\""; exit 1; }
slug="${1// /}"; d="$(cd "$(dirname "$0")" && pwd)/fonts"; mkdir -p "$d"; w=400; n=0
while read -r l; do
  case "$l" in
    font-weight*) w="${l##* }" ;;
    *) curl -sf "$l" -o "$d/$slug-$w.ttf"; n=$((n+1))
       echo "@font-face{font-family:'$1';font-weight:$w;src:url(../../../kit/fonts/$slug-$w.ttf)}" ;;
  esac
done < <(curl -sf "https://fonts.googleapis.com/css2?family=${1// /+}:wght@${2:-400}" | grep -oE "font-weight: [0-9]+|https://[^)]+ttf")
[ "$n" -gt 0 ] || { echo "no font found: $1 $2" >&2; exit 1; }
