import { expect, it } from 'vitest';
import type { Post } from '../src/data/types';
import { buildCanvas, pack, tileWidths } from '../src/graph/layout';
import { shownNumber } from '../src/lib/stats';

const post = (id: string, more: Partial<Post> = {}): Post => ({ id, kind: 'outside', title: id, image: id, ...more });

it('uses views when a post has them and likes when it does not', () => {
  expect(shownNumber(post('a', { stats: { views: 900, likes: 40 } }), 'auto')).toMatchObject({ key: 'views', value: 900 });
  expect(shownNumber(post('b', { stats: { likes: 40 } }), 'auto')).toMatchObject({ key: 'likes', value: 40 });
  expect(shownNumber(post('c'), 'auto')).toBeNull();
  expect(shownNumber(post('b', { stats: { likes: 40 } }), 'views')).toBeNull();
});

it('makes better posts bigger, and never compares likes with views', () => {
  const posts = [post('top', { stats: { likes: 50000 } }), post('low', { stats: { likes: 100 } }), post('seen', { stats: { views: 3000 } }), post('none')];
  const w = tileWidths(posts, (p) => shownNumber(p, 'auto'));
  expect(w(posts[0])).toBeGreaterThan(w(posts[1]) * 1.8);
  expect(w(posts[2])).toBe(w(posts[0])); // The best by views is as big as the best by likes.
  expect(w(posts[3])).toBeLessThan(w(posts[1]));
});

const clear = (boxes: { x: number; y: number; w: number; h: number }[]) => boxes.every((a, i) => boxes.slice(i + 1).every((b) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.01 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 0.01));

it('packs boxes without overlaps', () => {
  expect(clear(pack(Array.from({ length: 150 }, (_, i) => ({ w: 180 - i, h: 60 + ((i * 37) % 90) })), 8, 1.2))).toBe(true);
});

it('lays out 1,500 posts quickly, with no tile on top of another', () => {
  const posts = Array.from({ length: 1500 }, (_, i) => post('p' + i, { design: 'Style ' + (i % 9), stats: i % 3 ? { likes: i * 7 } : undefined, inspiredBy: i > 1 && i % 50 === 0 ? ['p1'] : undefined }));
  const start = performance.now(), m = buildCanvas(posts, (p) => p.design!, tileWidths(posts, (p) => shownNumber(p, 'auto')), { w: 390, h: 640 }, new Map());
  expect(performance.now() - start).toBeLessThan(2500);
  expect(m.nodes.filter((n) => n.post)).toHaveLength(1500);
  expect(m.links).toHaveLength(29);
  expect(clear(m.nodes.map((n) => n.tile!))).toBe(true);
});
