import { expect, it } from 'vitest';
import { layout, type Item } from '../src/graph/layout';

const items: Item[] = Array.from({ length: 90 }, (_, i) => ({ id: 'n' + i, r: 14 + (i % 5) * 5, group: 'group ' + Math.floor(Math.sqrt(i * 1.7)) }));
const r = new Map(items.map((i) => [i.id, i.r]));
const run = (w: number, h: number) => layout(items, [['n1', 'n80'], ['n4', 'n60']], () => 110, 22, w, h);

it.each([[390, 560], [1200, 700], [300, 300]])('fits every post on a %i by %i screen with no overlaps', (w, h) => {
  const l = run(w, h);
  expect(l.nodes).toHaveLength(items.length);
  expect(l.box.w * l.scale).toBeLessThanOrEqual(w * 1.05);
  expect(l.box.h * l.scale).toBeLessThanOrEqual(h * 1.05);
  for (let i = 0; i < l.nodes.length; i++)
    for (let j = i + 1; j < l.nodes.length; j++) {
      const a = l.nodes[i], b = l.nodes[j];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(r.get(a.id)! + r.get(b.id)! - 0.5);
    }
});
it('draws the same map every time', () => expect(run(390, 560)).toEqual(run(390, 560)));
it('copes with nothing to show', () => expect(layout([], [], () => 1, 1, 100, 100).nodes).toEqual([]));
