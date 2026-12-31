# contentio

A visual map for planning social media content. A graph links every post to its category, page, format, angle or design style, and to the posts that inspired it.

![The graph: glowing threads from each category to its posts, beside a list of them](docs/graph.png)

- **Graph, as a canvas:** every cover in view at once, in groups, with threads from the posts you saved to the ones they led to. Covers are sized by views, Instagram's name for impressions, or by likes where a post has no views. Tap one to bring it close, and again to open it.
- **Graph, as threads:** the same posts as marks tied to their group, sized by likes. A filled square is yours, an empty one is saved. Tap one to follow its threads, drag it to pull the graph around, and zoom in to see names and covers. The list beside it shows the same posts, best first.
- **Inspiration:** posts and whole pages you like, with their numbers and what to borrow. Import a page's posts from a CSV, such as an [Open Feed Sorter](https://github.com/andreadorizza/open-feed-sorter) export.
- **Our posts:** a pipeline from idea to posted, a posting calendar, reminders to add numbers, and a library of every hook.
- **What works:** compares results by design style (with the covers), keyword, category, angle and format, puts one of your posts next to a top performer, and suggests what to make next.
- **Design styles:** pick one for a post, or let Claude name it from the cover (in the Claude artifact only). The starting list is `DESIGNS` in `src/data/types.ts`.
- **Back up or restore** (in Our posts): a full JSON backup, and a CSV for spreadsheets.

## Run it

```sh
npm install
npm run dev
```

It opens with the ThinkBridge seed posts (the Ohio evening queue and the 20 post batch, posts 11 to 35) and keeps everything in your browser. There is no account and no server. The made-up cooking data in `src/data/demo.ts` is kept as a labelled fallback and is not loaded by default.

```sh
npm test        # unit tests
npm run build   # type check, then write dist/
npm run test:e2e   # browser tests on what is in dist/, so build first
```

The browser tests need Chromium once: `npx playwright install chromium`. CI runs all three on every pull request and every push to `main`.

## How it is put together

| Folder | What it holds |
| --- | --- |
| `src/data` | The data types, demo data, and one file per place that content can be stored |
| `src/graph` | The two layouts, the drawing, and the graph view |
| `src/lib` | Stats, number parsing and form rules, all without any interface code |
| `src/views`, `src/ui` | The other tabs, the detail sheets and the forms |

## Where it runs, and where content lives

The copy in daily use is a private Claude artifact, and **its database is the one source of truth**. Add posts and numbers there. The browser version is for trying the app and for development. The two don't sync, so numbers typed into one never reach the other unless you move them with a backup.

| | Claude artifact | Browser |
| --- | --- | --- |
| Used for | Daily work | Trying it out, development |
| Kept in | The artifact's database, on every device you sign in on | IndexedDB, in that one browser |
| Starts with | Nothing. This code never adds posts to it | The 25 ThinkBridge posts in `src/data/seed.ts`, once, when the browser has no data yet |
| After an update | Rows stay as they are | Rows stay as they are. The one migration so far (version 1 to 2) removes posts and pages that came from the old demo data, even if they were edited, keeps everything else, and adds the ThinkBridge posts |
| Cover pictures in a backup | No, they stay with the artifact | Yes |
| Most rows | 25,000, set by Claude | What the browser allows |

There is no public website. To update the artifact, wait for CI to pass on `main`, run `npm ci && npm run build`, then ask Claude to update it with `dist/index.html` and `dist/app.js`. That replaces the code and leaves the database alone. The artifact needs the `db`, `assets`, `sample` (with images) and `downloads` capabilities. It isn't automated, because only its owner can update it from Claude.

A backup restores in three ways: add what is missing, also let the backup win where both have the same id, or replace everything. All three can be undone right after.

A `Store` (see `src/data/types.ts`) decides where content lives:

- `src/data/local.ts` uses IndexedDB in the browser. This is the default. To change its layout, raise the version there and migrate.
- `src/data/artifact.ts` uses the database of a Claude artifact, which also allows reading numbers from a screenshot and suggesting hooks. It is used when the page runs inside Claude. Claude returns at most 1,000 rows a query, so `src/data/pages.ts` reads bigger collections in windows, and the app says so if any row can't be reached.

To add another backend, implement `Store` and pick it in `src/main.tsx`.

## Rights

This repo is public so the code can be read. No license is granted, so all rights are reserved: please don't copy, change or redistribute it without permission. `"private": true` in `package.json` matches that by keeping it off npm.

Anything committed here can be read by anyone, for good. That includes the 25 real ThinkBridge posts in `src/data/seed.ts`, with their hooks, planned times and notes. The posts in `src/data/demo.ts` are made up. Numbers and all other posts belong in the app or a backup file, not in this repo.

Built with Preact, Vite and parts of D3. The JetBrains Mono font comes from Fontsource, under the SIL Open Font License 1.1.
