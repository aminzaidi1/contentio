import type { Post, Page, Stats, StatKey } from '../data/types';
import { STAT_KEYS } from '../data/types';
import { parseCount, parseHandle, safeLink } from './text';

export class FieldError extends Error { constructor(message: string, public field: string) { super(message); } }

const LABEL: Record<StatKey, string> = { likes: 'Likes', comments: 'Comments', saves: 'Saves', shares: 'Shares', reposts: 'Reposts', views: 'Views', reach: 'Reach' };
export const statLabel = (k: StatKey) => LABEL[k];

/** Drops blanks, so nothing empty is ever stored. */
export function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length))) as T;
}
const link = (s: string) => { if (s && !safeLink(s)) throw new FieldError('The link should start with https://', 'link'); return s; };

/** Stores new stats and moves the old reading into history, unless it was read the same day. */
export function withStats(post: Omit<Post, 'id'>, stats: Stats, day: string): Omit<Post, 'id'> {
  const old = post.stats ?? {};
  if (STAT_KEYS.every((k) => old[k] === stats[k])) return post;
  const next = { ...post };
  if (Object.keys(old).length && post.statsOn !== day) next.history = [...(post.history ?? []), { on: post.statsOn ?? '', ...old }].slice(-40);
  if (Object.keys(stats).length) { next.stats = stats; next.statsOn = day; } else { delete next.stats; delete next.statsOn; }
  return next;
}

/** Applies the form to a stored post. Fields the form doesn't show are left as they were. Throws FieldError on bad input. */
export function applyPost(old: Omit<Post, 'id'> | null, kind: Post['kind'], f: Record<string, string>, inspiredBy: string[], image: string | undefined, ownPage: string, day: string): Omit<Post, 'id'> {
  const v = (k: string) => (f[k] ?? '').trim();
  if (!v('title')) throw new FieldError('Add a title.', 'title');
  const stats: Stats = {};
  for (const k of STAT_KEYS) {
    const n = parseCount(v(k));
    if (Number.isNaN(n)) throw new FieldError(`${LABEL[k]} should be a number, like 453 or 12K.`, k);
    if (n != null) stats[k] = n;
  }
  const page = kind === 'ours' ? ownPage : parseHandle(v('page'));
  if (!page) throw new FieldError('Add the page it came from.', 'page');
  const base = withStats(old ?? { kind, title: '', addedOn: day, source: 'Added on the page' }, stats, day);
  const shared = { ...base, kind, page, title: v('title'), theme: v('theme'), angle: v('angle'), design: v('design'), format: v('format'), keyword: v('keyword').toUpperCase(), link: link(v('link')), postedOn: v('postedOn'), notes: v('notes'), image };
  return clean(kind === 'ours' ? { ...shared, status: v('status') || 'Idea', plannedOn: v('plannedOn'), hook: v('hook'), inspiredBy } : { ...shared, status: 'Saved', hook: v('title'), works: v('works') });
}

export const newPage = (handle: string): Omit<Page, 'id'> => ({ name: '@' + handle, handle, kind: 'outside', link: `https://www.instagram.com/${handle}/` });

export function applyPage(old: Omit<Page, 'id'> | null, f: Record<string, string>, day: string): Omit<Page, 'id'> {
  const v = (k: string) => (f[k] ?? '').trim();
  const handle = parseHandle(v('handle'));
  if (!handle && old?.kind !== 'ours') throw new FieldError('Add the page’s Instagram name.', 'handle');
  const count = (k: string, message: string) => { const n = parseCount(v(k)); if (Number.isNaN(n)) throw new FieldError(message, k); return n ?? undefined; };
  const followers = count('followers', 'Followers should be a number, like 22464 or 22K.');
  const postsCount = count('postsCount', 'Posts should be a number.');
  const base = old ?? newPage(handle);
  const moved = base.followers !== followers || base.postsCount !== postsCount;
  return clean({ ...base, handle, followers, postsCount, link: link(v('link')) || (handle ? `https://www.instagram.com/${handle}/` : ''), notes: v('notes'), checkedOn: moved ? day : base.checkedOn });
}
