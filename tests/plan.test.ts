import { expect, it } from 'vitest';
import type { Post } from '../src/data/types';
import { findByLink, readExport } from '../src/lib/csv';
import { gaps, sequels } from '../src/lib/next';
import { monthDays, numbersDue, shiftMonth, spread } from '../src/lib/plan';

const post = (id: string, x: Partial<Post> = {}): Post => ({ id, title: id, kind: 'ours', status: 'Posted', ...x });
const day = '2027-01-20';

it('asks for numbers once a post has settled', () => {
  expect(numbersDue(post('a'), day)).toBe('No numbers yet');
  expect(numbersDue(post('a', { postedOn: '2027-01-15' }), day)).toBeNull();
  expect(numbersDue(post('a', { postedOn: '2027-01-13' }), day)).toBe('Up for 7 days');
  expect(numbersDue(post('a', { postedOn: '2027-01-04', stats: { likes: 1 }, statsOn: '2027-01-05' }), day)).toBe('Has early numbers only');
  expect(numbersDue(post('a', { postedOn: '2027-01-04', stats: { likes: 1 }, statsOn: '2027-01-11' }), day)).toBeNull();
  expect(numbersDue(post('a', { status: 'Ready to post' }), day)).toBeNull();
});
it('spreads posts over free days, across a month end', () => {
  const out = spread([post('a'), post('b'), post('c')], [post('x', { plannedOn: '2027-01-31' })], '2027-01-30', 1);
  expect([...out.values()]).toEqual(['2027-01-30', '2027-02-01', '2027-02-02']);
  expect([...spread([post('a'), post('b'), post('c')], [], '2027-01-30', 2).values()]).toEqual(['2027-01-30', '2027-01-30', '2027-01-31']);
});
it('lays out a month from Monday', () => {
  const d = monthDays('2027-01');
  expect([d[0], d.length, d.includes('2027-01-31')]).toEqual(['2026-12-28', 35, true]);
  expect(shiftMonth('2027-01', -1)).toBe('2026-12');
});
it('reads an Open Feed Sorter export', () => {
  const rows = readExport('\uFEFFProfile,URL,Date,Views,Likes,Comments,Outlier,Caption\r\nsome.page,https://www.instagram.com/reel/AbC-1/,2027-01-02T00:00:00.000Z,12000,300,4,3.4x,"\nBig ""idea"", really\nmore"\r\nsome.page,https://www.instagram.com/p/Zz/,2027-01-03T00:00:00.000Z,,90,,,\r\n');
  expect(rows[0]).toEqual({ page: 'some.page', link: 'https://www.instagram.com/reel/AbC-1/', title: 'Big "idea", really', postedOn: '2027-01-02', stats: { views: 12000, likes: 300, comments: 4 }, outlier: 3.4, format: 'Video' });
  expect(rows[1]).toMatchObject({ title: 'Untitled post', stats: { likes: 90 }, outlier: null });
  expect(findByLink([post('p', { link: 'https://instagram.com/some.page/reel/AbC-1/?igsh=1' })], rows[0].link)?.id).toBe('p');
  expect(() => readExport('a,b\n1,2')).toThrow(/header row/);
  expect(() => readExport('')).toThrow(/no posts/);
});
it('finds winning angles we have not used, and our own winners', () => {
  const out = (id: string, angle: string, likes: number, comments: number) => post(id, { kind: 'outside', angle, stats: { likes, comments } });
  const all = [out('1', 'List', 100, 30), out('2', 'Story', 100, 40), out('3', 'Dull', 100, 1), post('m', { angle: 'Story' })];
  expect(gaps(all, new Map(), 'commentRate', 'angle', () => false).map((g) => [g.value, g.made])).toEqual([['List', 0], ['Story', 1]]);
  const mine = [10, 10, 10, 10, 30].map((likes, i) => post('m' + i, { stats: { likes } }));
  expect(sequels(mine, new Map(), 'likes').map((s) => [s.post.id, s.times])).toEqual([['m4', 3]]);
  expect(sequels(mine.slice(1), new Map(), 'likes')).toEqual([]);
});
