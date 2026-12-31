import { STAT_KEYS, type Collection, type Page, type Post } from '../data/types';

/** Everything in the app as one file. `images` holds covers as data URLs, when the store can read them back. */
export interface Backup { app: 'contentio'; version: 1; savedAt: string; posts: Post[]; pages: Page[]; images?: Record<string, string> }
export const makeBackup = (posts: Post[], pages: Page[], savedAt: string, images: Record<string, string> = {}): Backup =>
  ({ app: 'contentio', version: 1, savedAt, posts, pages, ...(Object.keys(images).length && { images }) });

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const goodId = (v: unknown): v is string => typeof v === 'string' && /^[\w.~:@+-]{1,200}$/.test(v) && !/^\.\.?$/.test(v);
const stats = (v: Row) => Object.fromEntries(STAT_KEYS.filter((k) => typeof v[k] === 'number' && Number.isFinite(v[k])).map((k) => [k, v[k]]));
const TEXT = ['title', 'name', 'page', 'handle', 'hook', 'status', 'theme', 'batch', 'postNo', 'format', 'angle', 'design', 'keyword', 'link', 'plannedOn', 'postedOn', 'statsOn', 'works', 'avoid', 'notes', 'image', 'source', 'addedOn', 'checkedOn'];
const COUNTS = ['slides', 'followers', 'postsCount'];

/** Keeps a row only if the app can show it, and drops fields of the wrong type. Fields it doesn't know stay as they are. */
function readRow(v: unknown, name: 'title' | 'name'): Row | null {
  if (!isRow(v) || !goodId(v.id) || typeof v[name] !== 'string' || !v[name] || (v.kind !== 'ours' && v.kind !== 'outside')) return null;
  const row: Row = { ...v };
  for (const k of TEXT) if (k in row && typeof row[k] !== 'string') delete row[k];
  for (const k of COUNTS) if (k in row && !Number.isFinite(row[k])) delete row[k];
  if ('stats' in row) { if (isRow(row.stats)) row.stats = stats(row.stats); else delete row.stats; }
  if ('history' in row) { if (Array.isArray(row.history)) row.history = row.history.filter(isRow).map((h) => ({ on: typeof h.on === 'string' ? h.on : '', ...stats(h) })); else delete row.history; }
  if ('inspiredBy' in row) { if (Array.isArray(row.inspiredBy)) row.inspiredBy = row.inspiredBy.filter(goodId); else delete row.inspiredBy; }
  return row;
}

/** Reads a backup file. Throws with a plain message when it isn't one. `unreadable` counts rows that had to be left out. */
export function readBackup(text: string): { backup: Backup; unreadable: number } {
  let v: unknown;
  try { v = JSON.parse(text); } catch { throw new Error('That file isn’t a backup. Choose the .json file you saved from here.'); }
  if (!isRow(v) || v.app !== 'contentio' || !Array.isArray(v.posts) || !Array.isArray(v.pages)) throw new Error('That file isn’t a backup. Choose the .json file you saved from here.');
  if (v.version !== 1) throw new Error('That backup was made by a newer version of this app.');
  const posts = v.posts.map((p) => readRow(p, 'title')), pages = v.pages.map((p) => readRow(p, 'name'));
  const once = (rows: (Row | null)[]) => [...new Map(rows.filter((r) => r !== null).map((r) => [r.id, r])).values()];
  const images = isRow(v.images) ? Object.fromEntries(Object.entries(v.images).filter((e): e is [string, string] => typeof e[1] === 'string' && IMAGE.test(e[1]))) : undefined;
  const backup: Backup = { app: 'contentio', version: 1, savedAt: typeof v.savedAt === 'string' ? v.savedAt : '', posts: once(posts) as unknown as Post[], pages: once(pages) as unknown as Page[], ...(images && { images }) };
  if (!backup.posts.length && !backup.pages.length) throw new Error('That backup is empty.');
  return { backup, unreadable: [...posts, ...pages].filter((r) => !r).length };
}

/** `add` keeps what is here, `update` lets the backup win when both have the same id, `replace` also deletes what the backup lacks. */
export type RestoreMode = 'add' | 'update' | 'replace';
export interface Change { from: Collection; id: string; /** Null deletes. */ data: object | null; old: object | null }

const same = (a: unknown, b: unknown): boolean =>
  a === b || (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => same(x, b[i])) : isRow(a) && isRow(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => k in b && same(a[k], b[k])));

export function planRestore(b: Backup, here: { posts: Map<string, Post>; pages: Map<string, Page> }, mode: RestoreMode) {
  const changes: Change[] = [];
  const count = { added: 0, updated: 0, deleted: 0 };
  const bare = ({ id: _id, ...rest }: Post | Page) => rest;
  for (const from of ['pages', 'posts'] as const) {
    const now: Map<string, Post | Page> = here[from], rows: (Post | Page)[] = b[from];
    for (const row of rows) {
      const old = now.get(row.id);
      if (!old) { changes.push({ from, id: row.id, data: bare(row), old: null }); count.added++; }
      else if (mode !== 'add' && !same(old, row)) { changes.push({ from, id: row.id, data: bare(row), old: bare(old) }); count.updated++; }
    }
    if (mode === 'replace') { const kept = new Set(rows.map((r) => r.id)); for (const [id, old] of now) if (!kept.has(id)) { changes.push({ from, id, data: null, old: bare(old) }); count.deleted++; } }
  }
  return { changes, ...count };
}

const IMAGE = /^data:(image\/(?:png|jpeg|webp|gif));base64,([\w+/=]+)$/;
export function toBlob(url: string): Blob | null {
  const m = url.match(IMAGE);
  if (!m) return null;
  try { return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] }); } catch { return null; }
}
export const toDataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b); });
