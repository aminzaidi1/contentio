import { expect, it } from 'vitest';
import { watchAll, type Query, type Snap } from '../src/data/pages';

/** A database that, like the real one, returns at most `limit` rows, sorts missing fields last and tells live listeners about every change. */
function fakeDb(rows: Map<string, Record<string, unknown>>) {
  const live = new Set<() => void>();
  const query = (from?: string, field = '', n = Infinity): Query => ({
    where: (f, _op, v) => query(v as string, f, n), orderBy: (f) => query(from, f, n), limit: (m) => query(from, field, m),
    onSnapshot(next) {
      const push = () => queueMicrotask(() => {
        if (!live.has(push)) return;
        const docs: Snap[] = [...rows].filter(([, d]) => from === undefined || (typeof d[field] === 'string' && (d[field] as string) >= from))
          .sort(([a, x], [b, y]) => { const p = x[field] as string | undefined, q = y[field] as string | undefined; return p === q ? (a < b ? -1 : 1) : p === undefined ? 1 : q === undefined ? -1 : p < q ? -1 : 1; })
          .slice(0, n).map(([id, d]) => ({ id, exists: true, data: () => d }));
        next({ docs, empty: !docs.length, metadata: { fromCache: false } });
      });
      live.add(push); push();
      return () => void live.delete(push);
    },
  });
  return { query: query(), changed: () => live.forEach((f) => f()), listeners: () => live.size };
}
const settle = () => new Promise((ok) => setTimeout(ok, 20));
const make = (n: number, title = (i: number) => `Post ${String((i * 7919) % n).padStart(5, '0')}`) => new Map<string, Record<string, unknown>>(Array.from({ length: n }, (_, i) => [`p${i}`, { title: title(i) }]));

it('reads every row past the 1,000 row cap, and only answers when it has them all', async () => {
  const seen: number[] = [], db = fakeDb(make(2300));
  const stop = watchAll(db.query, 'title', (r, complete) => { expect(complete).toBe(true); seen.push(r.length); }, () => {});
  await settle();
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set([2300]));
  stop();
  expect(db.listeners()).toBe(0);
});
it('follows adds, edits and deletes in any window', async () => {
  const rows = make(25), db = fakeDb(rows);
  let now: Snap[] = [];
  watchAll(db.query, 'title', (r) => (now = r), () => {}, 10);
  await settle();
  const check = async () => { db.changed(); await settle(); expect(new Map(now.map((d) => [d.id, d.data()]))).toEqual(rows); };
  rows.set('first', { title: 'A' }); await check();
  rows.set('last', { title: 'Z' }); await check();
  rows.set('p3', { title: 'Zz' }); await check();
  for (const id of [...rows.keys()].slice(0, 20)) rows.delete(id);
  await check();
  expect(db.listeners()).toBe(1);
});
it('copes with a title that sits across two windows', async () => {
  let now: Snap[] = [];
  watchAll(fakeDb(make(25, (i) => (i < 8 ? 'A' : i < 16 ? 'Same' : `Z${i}`))).query, 'title', (r) => (now = r), () => {}, 10);
  await settle();
  expect(now).toHaveLength(25);
});
it.each([['share one title', () => 'Same'], ['have no title', () => undefined as unknown as string]])('says so when a full window of rows %s', async (_, title) => {
  let answer: [number, boolean] | null = null;
  watchAll(fakeDb(make(25, title)).query, 'title', (r, complete) => (answer = [r.length, complete]), () => {}, 10);
  await settle();
  expect(answer).toEqual([10, false]);
});
