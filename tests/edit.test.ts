import { expect, it } from 'vitest';
import type { Post } from '../src/data/types';
import { applyPage, applyPost, FieldError } from '../src/lib/edit';

const day = '2027-01-05';
const save = (old: Omit<Post, 'id'> | null, f: Record<string, string>, kind: Post['kind'] = 'outside') => applyPost(old, kind, f, [], undefined, 'mine', day);

it('adds a saved post and leaves out blanks', () => {
  expect(save(null, { title: ' Big idea ', page: '@Some.Page', likes: '12K', saves: '', keyword: 'free' })).toEqual({
    kind: 'outside', title: 'Big idea', hook: 'Big idea', page: 'some.page', status: 'Saved', stats: { likes: 12000 }, statsOn: day, keyword: 'FREE', addedOn: day, source: 'Added on the page',
  });
});
it('keeps older numbers, and fields the form does not show', () => {
  const old = { kind: 'ours' as const, title: 'A', page: 'mine', batch: 'Batch 1', postNo: '16', slides: 4, stats: { likes: 10 }, statsOn: '2027-01-01' };
  const next = save(old, { title: 'A', likes: '20', status: 'Posted' }, 'ours');
  expect(next).toMatchObject({ batch: 'Batch 1', postNo: '16', slides: 4, stats: { likes: 20 }, statsOn: day, history: [{ on: '2027-01-01', likes: 10 }] });
  expect(save(next, { title: 'A', likes: '25', status: 'Posted' }, 'ours').history).toHaveLength(1);
  expect(save(next, { title: 'B', likes: '20', status: 'Posted' }, 'ours').statsOn).toBe(day);
});
it.each([[{ title: '' }, 'title'], [{ title: 'A' }, 'page'], [{ title: 'A', page: 'x', reach: 'abc' }, 'reach'], [{ title: 'A', page: 'x', link: 'javascript:1' }, 'link']])('refuses %j', (f, field) => {
  try { save(null, f as unknown as Record<string, string>); expect.unreachable(); } catch (e) { expect((e as FieldError).field).toBe(field); }
});
it('edits pages', () => {
  const g = applyPage(null, { handle: 'https://instagram.com/abc/', followers: '22K' }, day);
  expect(g).toEqual({ name: '@abc', handle: 'abc', kind: 'outside', followers: 22000, link: 'https://www.instagram.com/abc/', checkedOn: day });
  expect(applyPage({ ...g, checkedOn: '2026-01-01' }, { handle: 'abc', followers: '22000', notes: 'hi' }, day).checkedOn).toBe('2026-01-01');
});
