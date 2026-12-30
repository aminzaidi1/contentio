import type { Page, Post } from './types';

/* Made-up posts and pages for a pretend cooking account. Nothing here is real. */
const page = (id: string, name: string, followers: number, notes: string): Page => ({ id, handle: id, name, followers, notes, kind: 'outside', postsCount: Math.round(followers / 90) });
export const demoPages: Page[] = [
  { id: 'mykitchen', name: 'My kitchen', kind: 'ours', followers: 1840, notes: 'Your own page. Rename it to match yours.' },
  page('demo.weeknight', '@demo.weeknight', 48200, 'Fast dinners, one template for every post.'),
  page('demo.breadlab', '@demo.breadlab', 9100, 'Small page, very loyal comments.'),
  page('demo.pantrymap', '@demo.pantrymap', 212000, 'Dense maps and charts that people save.'),
];
const out = (id: string, page: string, title: string, theme: string, format: string, angle: string, likes: number, comments: number, keyword?: string): Post => ({ id, kind: 'outside', page, title, hook: title, theme, format, angle, keyword, status: 'Saved', stats: { likes, comments, shares: Math.round(likes * 0.06) }, statsOn: '2026-12-01', source: 'Demo data' });
const mine = (n: number, title: string, theme: string, format: string, angle: string, status: string, inspiredBy?: string[], stats?: Post['stats']): Post => ({ id: `m${n}`, kind: 'ours', page: 'mykitchen', title, hook: title, theme, format, angle, status, inspiredBy, stats, statsOn: stats && '2026-12-01', postNo: String(n).padStart(2, '0'), source: 'Demo data' });
export const demoPosts: Post[] = [
  out('o1', 'demo.weeknight', '5 dinners from one roast chicken', 'Weeknight', 'Carousel', 'Resource list', 18400, 212),
  out('o2', 'demo.weeknight', 'You are salting too late', 'Technique', 'Single', 'Myth or finding', 9200, 340),
  out('o3', 'demo.breadlab', 'Sourdough, ranked by regret', 'Baking', 'Single', 'Tier list', 3100, 410, 'BREAD'),
  out('o4', 'demo.breadlab', 'I ruined 40 loaves so you can skip it', 'Baking', 'Carousel', 'Confession', 5200, 96),
  out('o5', 'demo.pantrymap', 'Every spice on one page', 'Pantry', 'Carousel', 'Cheat sheet', 61000, 1900, 'SPICE'),
  out('o6', 'demo.pantrymap', 'What goes with what', 'Pantry', 'Single', 'Cheat sheet', 27300, 180),
  mine(1, 'Pasta water is an ingredient', 'Technique', 'Single', 'Myth or finding', 'Posted', ['o2'], { likes: 210, comments: 9, saves: 64, shares: 12, reach: 3900 }),
  mine(2, 'Knives you actually need', 'Pantry', 'Carousel', 'Tier list', 'Posted', ['o3'], { likes: 340, comments: 41, saves: 120, shares: 33, reach: 5200 }),
  mine(3, 'The 20 minute curry', 'Weeknight', 'Carousel', 'How-to', 'Posted', undefined, { likes: 128, comments: 4, saves: 51, shares: 6, reach: 2100 }),
  mine(4, 'Oils on one page', 'Pantry', 'Carousel', 'Cheat sheet', 'Ready to post', ['o5']),
  mine(5, 'I burned the garlic. Again.', 'Technique', 'Single', 'Confession', 'Ready to post', ['o4']),
  mine(6, 'Three dinners, one tray', 'Weeknight', 'Carousel', 'Resource list', 'Ready to post', ['o1']),
  mine(7, 'Eggs by the minute', 'Technique', 'Single', 'Cheat sheet', 'In progress', ['o5']),
  mine(8, 'Banana bread, four ways', 'Baking', 'Carousel', 'Comparison', 'In progress'),
  mine(9, 'Why your cookies go flat', 'Baking', 'Single', 'Myth or finding', 'Idea', ['o2']),
  mine(10, 'Freezer rules', 'Pantry', 'Single', 'Warning', 'Idea'),
  mine(11, 'Leftover rice, five lives', 'Weeknight', 'Carousel', 'Resource list', 'Idea', ['o1']),
  mine(12, 'A week of lunches', 'Weeknight', 'Carousel', 'How-to', 'Not picked'),
];
export const demo = { posts: demoPosts, pages: demoPages };
