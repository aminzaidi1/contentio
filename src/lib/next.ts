import type { Page, Post } from '../data/types';
import { hasStats, median, MEASURES, type MeasureKey } from './stats';

const worth = (g: Gap) => (g.result / (g.made + 1)) * (g.from / (g.from + 1));
export interface Gap { value: string; result: number; from: number; made: number; example: Post }

/** Angles, formats or design styles that did well for others, set against how often we have used them. Strong results we have made least of come first, and a single post counts for less than several. */
export function gaps(posts: Post[], pages: Map<string, Page>, measure: MeasureKey, by: 'angle' | 'format' | 'design', skipped: (p: Post) => boolean): Gap[] {
  const of = (p: Post) => MEASURES[measure].of(p, pages.get(p.page ?? ''));
  const outside = posts.filter((p) => p.kind !== 'ours' && p[by] && of(p) != null);
  const typical = median(outside.map(of));
  if (typical == null) return [];
  return [...new Set(outside.map((p) => p[by]!))].map((value) => {
    const mine = outside.filter((p) => p[by] === value).sort((a, b) => of(b)! - of(a)!);
    return { value, result: median(mine.map(of))!, from: mine.length, made: posts.filter((p) => p.kind === 'ours' && p[by] === value && !skipped(p)).length, example: mine[0] };
  }).filter((g) => g.result >= typical).sort((a, b) => worth(b) - worth(a));
}

/** Our posts that did at least 1.5 times our usual. Empty until five posts have numbers, because "usual" means nothing before that. */
export function sequels(posts: Post[], pages: Map<string, Page>, measure: MeasureKey): { post: Post; times: number }[] {
  const mine = posts.filter((p) => p.kind === 'ours' && hasStats(p)).map((post) => ({ post, v: MEASURES[measure].of(post, pages.get(post.page ?? '')) })).filter((x): x is { post: Post; v: number } => x.v != null);
  const usual = mine.length >= 5 ? median(mine.map((x) => x.v)) : null;
  return usual ? mine.map(({ post, v }) => ({ post, times: v / usual })).filter((x) => x.times >= 1.5).sort((a, b) => b.times - a.times) : [];
}
