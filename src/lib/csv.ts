import type { Post, Stats, StatKey } from '../data/types';
import { parseCount, parseHandle, safeLink } from './text';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Spreadsheets run cells that start with these as formulas, so a quote goes in front. `readExport` takes it off again. */
const cell = (v: unknown) => { const s = String(v ?? ''), t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Writes posts with the headers `readExport` looks for, then the fields only this app has. */
export function writeCsv(posts: Post[], handle: (p: Post) => string): string {
  const cols: [string, (p: Post) => unknown][] = [
    ['Profile', handle], ['URL', (p) => p.link], ['Date', (p) => p.postedOn], ['Caption', (p) => p.title],
    ...STATS.map((k) => [k[0].toUpperCase() + k.slice(1), (p: Post) => p.stats?.[k]] as [string, (p: Post) => unknown]),
    ['Numbers from', (p) => p.statsOn], ['Hook', (p) => p.hook], ['Status', (p) => p.status], ['Category', (p) => p.theme], ['Angle', (p) => p.angle], ['Design style', (p) => p.design], ['Format', (p) => p.format], ['Keyword', (p) => p.keyword],
    ['Batch', (p) => p.batch], ['Post number', (p) => p.postNo], ['Planned for', (p) => p.plannedOn], ['Notes', (p) => p.notes], ['Id', (p) => p.id],
  ];
  return '\uFEFF' + [cols.map(([h]) => h), ...posts.map((p) => cols.map(([, of]) => cell(of(p))))].map((r) => r.join(',')).join('\r\n') + '\r\n';
}

export interface Imported { page: string; link: string; title: string; postedOn?: string; stats: Stats; outlier: number | null; format?: string }

const NAMES: Record<string, string[]> = {
  page: ['profile', 'page', 'author', 'username', 'account', 'handle'], link: ['url', 'link', 'post url', 'permalink'], date: ['date', 'posted', 'posted on', 'publish time', 'timestamp'],
  caption: ['caption', 'title', 'description', 'text'], outlier: ['outlier', 'outlier score'],
  likes: ['likes'], comments: ['comments'], saves: ['saves', 'saved'], shares: ['shares'], reposts: ['reposts'], views: ['views', 'plays'], reach: ['reach'],
};
const STATS: StatKey[] = ['likes', 'comments', 'saves', 'shares', 'reposts', 'views', 'reach'];

/** The address of a post without tracking codes, so the same post always matches itself. */
export const plainLink = (u?: string) => { const m = u?.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i); return m ? m[1] : (u ?? '').replace(/[?#].*$/, '').replace(/\/$/, ''); };

/** Reads an export with a header row, such as the one Open Feed Sorter writes. Throws with a plain message when it can't. */
export function readExport(text: string): Imported[] {
  const [head, ...rows] = parseCsv(text);
  if (!head || !rows.length) throw new Error('That file has no posts in it.');
  const names = head.map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(Object.entries(NAMES).map(([k, a]) => [k, names.findIndex((n) => a.includes(n))]));
  if (!STATS.some((k) => col[k] >= 0) || (col.caption < 0 && col.link < 0)) throw new Error('That file needs a header row with a link or caption, and at least one number such as Likes.');
  return rows.map((r) => {
    const at = (k: string) => (col[k] >= 0 ? (r[col[k]] ?? '').trim().replace(/^'(?=[=+\-@])/, '') : '');
    const stats: Stats = {};
    for (const k of STATS) { const n = parseCount(at(k)); if (n != null && !Number.isNaN(n)) stats[k] = n; }
    const line = at('caption').split('\n').map((x) => x.trim()).find(Boolean) ?? '';
    const link = safeLink(at('link')), score = parseFloat(at('outlier'));
    const day = at('date').match(/^\d{4}-\d\d-\d\d/)?.[0];
    return { page: parseHandle(at('page')), link, title: line.length > 90 ? line.slice(0, 88).trimEnd() + '…' : line || 'Untitled post', postedOn: day, stats, outlier: Number.isFinite(score) ? score : null, format: /\/reels?\//.test(link) ? 'Video' : undefined };
  });
}

/** Best first: by outlier score when the file has one, otherwise by likes, then views. */
export const byResult = (a: Imported, b: Imported) => (b.outlier ?? -1) - (a.outlier ?? -1) || (b.stats.likes ?? 0) - (a.stats.likes ?? 0) || (b.stats.views ?? 0) - (a.stats.views ?? 0);

export const findByLink = (posts: Post[], link: string) => (link ? posts.find((p) => p.link && plainLink(p.link) === plainLink(link)) : undefined);
