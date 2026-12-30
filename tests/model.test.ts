import { expect, it } from 'vitest';
import type { Post } from '../src/data/types';
import { buildModel, groupId, postSizes, simulate } from '../src/graph/model';

const posts: Post[] = Array.from({ length: 90 }, (_, i) => ({ id: 'p' + i, kind: i % 4 ? 'ours' : 'outside', title: 'Post ' + i, theme: 'Theme ' + (i % 9), stats: i % 4 ? undefined : { likes: 50 * i }, inspiredBy: i % 4 === 1 ? ['p' + (i - 1), 'gone'] : undefined }));
const size = postSizes(posts, (p) => p.stats?.likes ?? null, false);
const settle = (tall: number) => { const m = buildModel(posts, (p) => p.theme!, size, new Map()); simulate(m, tall, { spread: 1, length: 1 }).tick(300); return m; };

it('links each post to its group and to the posts that inspired it', () => {
  const m = buildModel(posts.slice(0, 2), (p) => p.theme!, size, new Map());
  expect(m.links.map((l) => [l.source.id, l.target.id, l.kind])).toEqual([['p0', groupId('Theme 0'), 'group'], ['p1', groupId('Theme 1'), 'group'], ['p0', 'p1', 'inspired']]);
});
it('settles without dots on top of each other, in the shape of the screen', () => {
  const m = settle(1.6);
  for (const [i, a] of m.nodes.entries()) for (const b of m.nodes.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan((a.r + b.r) * 0.8);
  const size = (k: 'x' | 'y') => Math.max(...m.nodes.map((n) => n[k])) - Math.min(...m.nodes.map((n) => n[k]));
  expect(size('y')).toBeGreaterThan(size('x'));
});
it('gives the same graph every time, and keeps dots in place when something changes', () => {
  const a = settle(1), b = settle(1), at = (m: typeof a) => m.nodes.map((n) => [n.id, n.x, n.y]);
  expect(at(a)).toEqual(at(b));
  const next = buildModel(posts, (p) => p.kind, size, new Map(a.nodes.map((n) => [n.id, n])));
  const same = buildModel(posts, (p) => p.theme!, () => 9, new Map(a.nodes.map((n) => [n.id, n])));
  expect(same.nodes.map((n) => [n.links, n.post ? n.r : 0])).toEqual(a.nodes.map((n) => [n.links, n.post ? 9 : 0]));
  expect(next.nodes.find((n) => n.id === 'p5')).toMatchObject({ x: a.nodes.find((n) => n.id === 'p5')!.x });
});
it('sizes dots against the best result', () => {
  const r = postSizes(posts, (p) => p.stats?.likes ?? null, true);
  expect([r(posts[88]), r(posts[1])]).toEqual([12, 4.5]);
  expect(r(posts[40])).toBeLessThan(r(posts[80]));
  expect(postSizes([], () => null, true)(posts[1])).toBe(4.5);
});
