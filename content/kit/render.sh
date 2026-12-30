#!/bin/bash
# usage: render.sh NN [pNN]  -> renders pNN/s1.html ... to out/pNN/slide_1.png ...
set -e
kit="$(cd "$(dirname "$0")" && pwd)"; b="$kit/../batches/batch-$1"
[ -n "$1" ] && [ -d "$b" ] || { echo "usage: render.sh NN [pNN]"; exit 1; }
n=0
for f in "$b"/${2:-p*}/s[0-9]*.html; do
  [ -f "$f" ] || continue
  s="$(basename "$f" .html)"
  "$kit/shot.sh" "$f" "$b/out/$(basename "$(dirname "$f")")/slide_${s#s}.png"; n=$((n+1))
done
echo "$n slides"
[ "$n" -gt 0 ]
