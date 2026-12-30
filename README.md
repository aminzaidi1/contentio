# contentio

A visual map for planning social media content. An Obsidian-style graph links every post to its category, page, format or angle, and to the posts that inspired it.

![The graph, with demo posts](docs/graph.png)

- **Graph:** your posts and the ones you saved, sized by likes. Tap a dot to follow its links, drag it to pull the graph around, and zoom in to see names and covers.
- **Inspiration:** posts and whole pages you like, with their numbers and what to borrow. Import a page's posts from a CSV, such as an [Open Feed Sorter](https://github.com/andreadorizza/open-feed-sorter) export.
- **Our posts:** a pipeline from idea to posted, a posting calendar, reminders to add numbers, and a library of every hook.
- **What works:** compares results by keyword, category, angle and format, puts one of your posts next to a top performer, and suggests what to make next.

## Run it

```sh
npm install
npm run dev
```

It opens with the ThinkBridge seed posts (the Ohio evening queue and the 20 post batch, posts 11 to 35) and keeps everything in your browser. There is no account and no server. The made-up cooking data in `src/data/demo.ts` is kept as a labelled fallback and is not loaded by default.

```sh
npm test        # unit tests
npm run build   # type check, then write dist/
```

## How it is put together

| Folder | What it holds |
| --- | --- |
| `src/data` | The data types, demo data, and one file per place that content can be stored |
| `src/graph` | The force layout, the canvas drawing, and the graph view |
| `src/lib` | Stats, number parsing and form rules, all without any interface code |
| `src/views`, `src/ui` | The other tabs, the detail sheets and the forms |

Day to day content is not part of this repo. The one exception is the starting seed in `src/data/seed.ts`, so a fresh browser opens on the real ThinkBridge queue instead of demo posts. After that, a `Store` (see `src/data/types.ts`) decides where content lives:

- `src/data/local.ts` uses IndexedDB in the browser. This is the default, and it loads the seed on first run. A browser still holding the old demo data has only its demo-labelled rows replaced, anything added by hand is kept.
- `src/data/artifact.ts` uses the database of a Claude artifact, which also allows reading numbers from a screenshot and suggesting hooks. It is used when the page runs inside Claude.

To add another backend, implement `Store` and pick it in `src/main.tsx`.

Built with Preact, Vite and parts of D3.
