import { expect, it } from 'vitest';
import { demo } from '../src/data/demo';
import type { Page, Post } from '../src/data/types';
import { makeBackup, planRestore, readBackup, toBlob, type RestoreMode } from '../src/lib/backup';
import { readExport, writeCsv } from '../src/lib/csv';

const full: Post = {
  id: 'u-1', kind: 'ours', title: 'Eggs, "soft"', page: 'mykitchen', hook: '=Six minutes', status: 'Posted', theme: 'Technique', batch: 'Batch 1', postNo: '16', format: 'Carousel', angle: 'How-to', keyword: 'EGG', slides: 4,
  link: 'https://www.instagram.com/p/AAA/', plannedOn: '2027-01-02', postedOn: '2027-01-03', stats: { likes: 10, comments: 2, saves: 3, shares: 4, reposts: 5, views: 600, reach: 700 }, statsOn: '2027-01-10',
  history: [{ on: '2027-01-05', likes: 4 }], works: 'Short', avoid: 'Long', notes: 'Line one\nLine two', inspiredBy: ['o1'], image: 'img1', source: 'Added on the page', addedOn: '2027-01-01',
};
const posts = [...demo.posts, full], image = 'data:image/png;base64,iVBORw0KGgo=';
const map = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
const none = { posts: new Map<string, Post>(), pages: new Map<string, Page>() };

it('gets every field back from a saved backup', () => {
  const saved = makeBackup(posts, demo.pages, '2027-01-10T00:00:00Z', { img1: image });
  const { backup, unreadable } = readBackup(JSON.stringify(saved));
  expect(unreadable).toBe(0);
  expect(backup).toEqual(JSON.parse(JSON.stringify(saved)));
  const plan = planRestore(backup, none, 'add');
  expect(plan).toMatchObject({ added: posts.length + demo.pages.length, updated: 0, deleted: 0 });
  const { id, ...rest } = full;
  expect(plan.changes.find((c) => c.id === id)!.data).toEqual(rest);
  expect(toBlob(backup.images!.img1)).toMatchObject({ type: 'image/png', size: 8 });
});
it.each<[RestoreMode, object, string[]]>([
  ['add', { added: 1, updated: 0, deleted: 0 }, ['b']], ['update', { added: 1, updated: 1, deleted: 0 }, ['a', 'b']], ['replace', { added: 1, updated: 1, deleted: 1 }, ['a', 'b', 'mine']],
])('restores with "%s"', (mode, counts, ids) => {
  const p = (id: string, title: string): Post => ({ id, kind: 'ours', title });
  const here = { posts: map([p('a', 'New here'), p('mine', 'Mine'), p('same', 'Same')]), pages: none.pages };
  const plan = planRestore(makeBackup([p('a', 'Old'), p('b', 'B'), p('same', 'Same')], [], ''), here, mode);
  expect(plan).toMatchObject(counts);
  expect(plan.changes.map((c) => c.id).sort()).toEqual(ids);
});
it('refuses files that are not backups, and leaves out rows it cannot show', () => {
  for (const bad of ['no', '[]', '{"posts":[],"pages":[]}', '{"app":"contentio","version":2,"posts":[],"pages":[]}', '{"app":"contentio","version":1,"posts":[],"pages":[]}']) expect(() => readBackup(bad)).toThrow(/backup/);
  const { backup, unreadable } = readBackup(JSON.stringify({ app: 'contentio', version: 1, posts: [{ id: 'a', kind: 'ours', title: 'A', stats: { likes: 'x', views: 3 }, notes: 5, inspiredBy: 'o1', later: 1 }, { id: '../x', kind: 'ours', title: 'B' }, null], pages: [], images: { i: 'https://x' } }));
  expect(unreadable).toBe(2);
  expect(backup.posts).toEqual([{ id: 'a', kind: 'ours', title: 'A', stats: { views: 3 }, later: 1 }]);
  expect(backup.images).toEqual({});
});
it('writes a CSV that the importer reads back, with formulas switched off', () => {
  const text = writeCsv([full, { id: 'x', kind: 'ours', title: '=1+1' }], (p) => p.page ?? '');
  expect(text).toContain("'=Six minutes");
  const [a, b] = readExport(text);
  expect(a).toEqual({ page: 'mykitchen', link: full.link, title: full.title, postedOn: full.postedOn, stats: full.stats, outlier: null, format: undefined });
  expect(b.title).toBe('=1+1');
});
