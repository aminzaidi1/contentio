#!/bin/bash
# usage: new-batch.sh NN [posts]  -> content/batches/batch-NN with one folder per post
set -e
[[ "$1" =~ ^[0-9]{2}$ ]] || { echo "usage: new-batch.sh NN [posts], for example: new-batch.sh 06"; exit 1; }
b="$(cd "$(dirname "$0")/.." && pwd)/batches/batch-$1"
[ -e "$b" ] && { echo "$b already exists"; exit 1; }
mkdir -p "$b"/{assets,photos,review}
echo "# Batch $1 specs" > "$b/SPECS.md"
for i in $(seq -f %02g 1 "${2:-10}"); do
  mkdir -p "$b/p$i" "$b/out/p$i"
  cat >> "$b/SPECS.md" <<S

## p$i
- Topic:
- Hook (the client's exact pick):
- Angle and who it is for:
- Format and slides:
- Look (not in looks/README.md):
- Slide by slide:
- Facts to check, with sources:
- Keyword and what it sends (or none):
- Inspired by, what we borrow, what we change:
S
done
echo "$b"
