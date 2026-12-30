#!/usr/bin/env python3
"""Compare a PDF's links with its text source. usage: check-pdf.py file.pdf asset.md
This only shows that the links match. Open each one to check that it goes to the right page."""
import re, sys
from pypdf import PdfReader

if len(sys.argv) != 3:
    sys.exit(__doc__)
clean = lambda u: u.rstrip(".,;)/")
want = {clean(u) for u in re.findall(r"https?://[^\s>\"')]+", open(sys.argv[2]).read())}
pages = PdfReader(sys.argv[1]).pages
got = set()
for page in pages:
    for a in page.get("/Annots") or []:
        uri = a.get_object().get("/A", {}).get("/URI")
        if uri:
            got.add(clean(uri))
print(len(pages), "pages,", len(got), "links")
for u in sorted(want - got):
    print("missing from PDF:", u)
for u in sorted(got - want):
    print("not in source:", u)
for u in sorted(got):
    print("open and check:", u)
sys.exit(want != got)
