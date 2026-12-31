import type { Page, Post, StatKey } from '../data/types';

const per100 = (p: Post, k: StatKey): number | null => (p.stats?.likes && p.stats[k] != null ? (p.stats[k]! / p.stats.likes) * 100 : null);
const raw = (k: StatKey) => (p: Post): number | null => p.stats?.[k] ?? null;
type Measure = { label: string; of: (p: Post, page?: Page) => number | null };

export const MEASURES = {
  commentRate: { label: 'Comments per 100 likes', of: (p) => per100(p, 'comments') },
  shareRate: { label: 'Shares per 100 likes', of: (p) => per100(p, 'shares') },
  saveRate: { label: 'Saves per 100 likes', of: (p) => per100(p, 'saves') },
  likeRate: { label: 'Likes per 100 followers', of: (p, g) => (g?.followers && p.stats?.likes != null ? (p.stats.likes / g.followers) * 100 : null) },
  likes: { label: 'Likes', of: raw('likes') },
  comments: { label: 'Comments', of: raw('comments') },
  saves: { label: 'Saves', of: raw('saves') },
  shares: { label: 'Shares', of: raw('shares') },
  reach: { label: 'Reach', of: raw('reach') },
  views: { label: 'Views (impressions)', of: raw('views') },
} satisfies Record<string, Measure>;
export type MeasureKey = keyof typeof MEASURES;

/** One number to show for a post, and which kind it is. */
export interface Shown { key: MeasureKey; value: number; isRate: boolean }
export type SizeKey = MeasureKey | 'auto';
/** `auto` is views, Instagram's name for impressions. Other people's posts rarely show them, so likes stand in there. */
export function shownNumber(p: Post, by: SizeKey, page?: Page): Shown | null {
  for (const key of by === 'auto' ? (['views', 'likes'] as const) : [by]) { const value = MEASURES[key].of(p, page); if (value != null) return { key, value, isRate: key.endsWith('Rate') }; }
  return null;
}

export const hasStats = (p: Post) => !!p.stats && Object.keys(p.stats).length > 0;

export function median(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export interface GroupResult { key: string; ours: number | null; oursCount: number; outside: number | null; outsideCount: number }

/** The middle result of each group, best first, with ours and outside posts kept apart. */
export function compareGroups(posts: Post[], pages: Map<string, Page>, measure: MeasureKey, groupOf: (p: Post) => string): GroupResult[] {
  const groups = new Map<string, { ours: number[]; outside: number[] }>();
  for (const p of posts) {
    const v = MEASURES[measure].of(p, pages.get(p.page ?? ''));
    if (v == null) continue;
    const k = groupOf(p);
    if (!groups.has(k)) groups.set(k, { ours: [], outside: [] });
    groups.get(k)![p.kind].push(v);
  }
  const best = (r: GroupResult) => Math.max(r.ours ?? 0, r.outside ?? 0);
  return [...groups]
    .map(([key, g]) => ({ key, ours: median(g.ours), oursCount: g.ours.length, outside: median(g.outside), outsideCount: g.outside.length }))
    .sort((a, b) => best(b) - best(a));
}
