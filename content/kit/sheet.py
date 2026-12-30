#!/usr/bin/env python3
"""Contact sheet. usage: sheet.py out.jpg THUMB_WIDTH COLUMNS img1 img2 ..."""
import sys
from PIL import Image

out, w, cols, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
if not files:
    sys.exit(__doc__)
thumbs = []
for f in files:
    im = Image.open(f).convert("RGB")
    thumbs.append(im.resize((w, round(im.height * w / im.width)), Image.LANCZOS))
h, gap = max(t.height for t in thumbs), 12
rows = -(-len(thumbs) // cols)
sheet = Image.new("RGB", (cols * (w + gap) + gap, rows * (h + gap) + gap), "#888")
for i, t in enumerate(thumbs):
    sheet.paste(t, (gap + i % cols * (w + gap), gap + i // cols * (h + gap)))
sheet.save(out, quality=82)
print(out, sheet.size, len(thumbs), "images")
