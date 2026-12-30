# Content workspace

Where social posts get made. The app in `src/` doesn't use this folder.

The full process, including past mistakes and how to find new angles, is in the Claude skill `thinkbridge-carousel`. This page only covers the files.

## Start a batch

```
content/kit/new-batch.sh 06      # makes content/batches/batch-06
```

| Path | What goes there |
|---|---|
| `kit/BRIEF.md` | Rules every helper reads before building a post |
| `looks/README.md` | Every visual style used so far, with cover sheets. Pick unused ones. |
| `batches/batch-NN/SPECS.md` | Topic, hook, format, look and facts to check, one section per post |
| `batches/batch-NN/pNN/s1.html ...` | Slide sources, one file per slide |
| `batches/batch-NN/out/pNN/` | `caption.md`, `asset.md` (text of the keyword PDF) and the rendered slides |
| `batches/batch-NN/assets/` | Keyword PDFs and `dm-replies.md` |
| `batches/batch-NN/photos/` | Paid or generated photos, as JPG. They can't be rebuilt, so commit them. |

Slides and fonts aren't committed, because both can be rebuilt. Finished slides live in Drive.

## Tools

```
kit/font.sh "Archivo" "500;900"           # downloads a Google font, prints its CSS
kit/shot.sh in.html out.png               # one 1080x1350 slide
kit/render.sh 06 [p03]                    # every slide in a batch, or one post
kit/sheet.py out.jpg 360 4 a.png b.png    # contact sheet for review
kit/pdf.sh in.html out.pdf                # keyword PDF
kit/check-pdf.py file.pdf asset.md        # do the PDF's links match its text source?
```

The Python tools need Pillow and pypdf.

## Commits

Commit after specs, after drafts, after finals and after saving to Drive, and push each time. The container is temporary, so work that isn't pushed is lost.

Never commit: account or Drive links, private chat text, other creators' images, or customer details.
