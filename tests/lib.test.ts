import { describe, expect, it } from 'vitest';
import type { Page, Post } from '../src/data/types';
import { compareGroups, median } from '../src/lib/stats';
import { parseCount, parseHandle, short, today } from '../src/lib/text';

describe('parseCount', () => {
  it.each([['453', 453], ['12,400', 12400], ['12K', 12000], ['1.2m', 1200000], ['0', 0]])('reads %s', (a, b) => expect(parseCount(a)).toBe(b));
  it('keeps blank apart from wrong', () => { expect(parseCount(' ')).toBeNull(); expect(parseCount('lots')).toBeNaN(); expect(parseCount('-3')).toBeNaN(); });
});
it('reads handles from names and links', () => {
  expect(parseHandle('@Some.Page')).toBe('some.page');
  expect(parseHandle('https://www.instagram.com/some_page/?hl=en')).toBe('some_page');
});
it('shortens big numbers', () => { expect(short(61200)).toBe('61.2K'); expect(short(12000)).toBe('12K'); expect(short(4231)).toBe('4,231'); });
it('uses the local date', () => expect(today(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05'));
it('finds the middle', () => { expect(median([3, 1, 2])).toBe(2); expect(median([4, 1, null, 2, 3])).toBe(2.5); expect(median([null])).toBeNull(); });

it('compares groups without mixing ours with others, and leaves out posts without numbers', () => {
  const p = (id: string, kind: Post['kind'], keyword: string | undefined, likes?: number, comments?: number): Post => ({ id, kind, title: id, page: 'a', keyword, stats: likes == null ? undefined : { likes, comments } });
  const posts = [p('1', 'outside', 'X', 100, 20), p('2', 'outside', 'X', 100, 40), p('3', 'outside', undefined, 100, 1), p('4', 'ours', 'X', 50, 5), p('5', 'ours', 'X')];
  const g = compareGroups(posts, new Map<string, Page>(), 'commentRate', (x) => (x.keyword ? 'yes' : 'no'));
  expect(g).toEqual([{ key: 'yes', ours: 10, oursCount: 1, outside: 30, outsideCount: 2 }, { key: 'no', ours: null, oursCount: 0, outside: 1, outsideCount: 1 }]);
  expect(compareGroups(posts, new Map(), 'likeRate', () => 'all')).toEqual([]);
});
