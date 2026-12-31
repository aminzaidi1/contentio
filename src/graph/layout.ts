import type { Post } from '../data/types';
import type { Shown } from '../lib/stats';
import { groupId, type Link, type Model, type Node } from './model';

/** The canvas shows every post as its own cover. Bigger tiles did better. */
const SMALLEST = 66, LARGEST = 184, PLAIN = 64, BARE = 0.55, TALL = 1.25, GAP = 8, HEAD = 58, APART = 26;

/** The width of a post's tile. Posts without a cover stay small, so the covers stand out. Each number is compared only with others of its kind, so a like is never held against a view. */
export function tileWidths(posts: Post[], shown: (p: Post) => Shown | null): (p: Post) => number {
  const top = new Map<string, number>(), scale = (s: Shown, v: number) => (s.isRate ? Math.sqrt(v) : Math.log10(1 + v / 10));
  for (const p of posts) { const s = shown(p); if (s) top.set(s.key, Math.max(top.get(s.key) ?? 0, s.value)); }
  return (p) => { const s = shown(p), best = s ? top.get(s.key)! : 0; return (s && best ? SMALLEST + (LARGEST - SMALLEST) * (scale(s, s.value) / scale(s, best)) ** 1.5 : PLAIN) * (p.image ? 1 : BARE); };
}

export interface Box { x: number; y: number; w: number; h: number }

/** Puts boxes around a middle point, the first ones closest, each in the nearest free spot on a spiral. `x` and `y` are the middle of a box. Nothing overlaps. */
export function pack(sizes: { w: number; h: number }[], gap: number, wide: number): Box[] {
  const placed: Box[] = [], cell = Math.max(1, ...sizes.map((s) => Math.max(s.w, s.h))) + gap, grid = new Map<number, Box[]>();
  const key = (i: number, j: number) => i * 65536 + j;
  const free = (b: Box) => {
    const i = Math.floor(b.x / cell), j = Math.floor(b.y / cell);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const o of grid.get(key(i + di, j + dj)) ?? [])
      if (Math.abs(o.x - b.x) < (o.w + b.w) / 2 + gap && Math.abs(o.y - b.y) < (o.h + b.h) / 2 + gap) return false;
    return true;
  };
  let last = 0;
  for (const s of sizes) {
    const pitch = Math.max(2, Math.min(s.w, s.h) * 0.12);
    // Small boxes may fill holes near the middle. With many, start further out to stay quick.
    for (let r = placed.length > 40 ? last * 0.75 : 0, a = 0; ; ) {
      const b = { x: Math.cos(a) * r * wide, y: (Math.sin(a) * r) / wide, ...s };
      if (free(b)) {
        last = r;
        // Slide in towards the middle until something is in the way.
        for (let step = pitch * 2; step > 0.7; step /= 2) for (let moved = true; moved; ) {
          moved = false;
          for (const axis of ['x', 'y'] as const) { const was = b[axis]; if (Math.abs(was) < step) continue; b[axis] -= Math.sign(was) * step; if (free(b)) moved = true; else b[axis] = was; }
        }
        placed.push(b);
        const k = key(Math.floor(b.x / cell), Math.floor(b.y / cell));
        const there = grid.get(k);
        if (there) there.push(b); else grid.set(k, [b]);
        break;
      }
      const step = r ? pitch / r : 1; a += Math.min(1, step); r += (pitch * Math.min(1, step)) / (Math.PI * 2);
    }
  }
  return placed;
}

const bounds = (boxes: Box[]) => ({
  x0: Math.min(...boxes.map((b) => b.x - b.w / 2)), x1: Math.max(...boxes.map((b) => b.x + b.w / 2)),
  y0: Math.min(...boxes.map((b) => b.y - b.h / 2)), y1: Math.max(...boxes.map((b) => b.y + b.h / 2)),
});

/** Lays the posts out in groups, with the group's name above. Tiles that were there before glide from where they are. */
export function buildCanvas(posts: Post[], groupOf: (p: Post) => string, widthOf: (p: Post) => number, screen: { w: number; h: number }, before: Map<string, { x: number; y: number }>): Model {
  const groups = new Map<string, Post[]>(), tall = screen.h / screen.w;
  for (const p of posts) { const g = groupOf(p); if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(p); }
  const made = [...groups].map(([name, list]) => {
    const order = [...list].sort((a, b) => Number(!!b.image) - Number(!!a.image) || widthOf(b) - widthOf(a) || a.id.localeCompare(b.id));
    const tiles = pack(order.map((p) => ({ w: widthOf(p), h: widthOf(p) * TALL })), GAP, 1.12), at = bounds(tiles);
    return { name, bare: list.every((p) => !p.image), order, tiles, at, w: at.x1 - at.x0, h: at.y1 - at.y0 + HEAD };
  }).sort((a, b) => Number(a.bare) - Number(b.bare) || b.w * b.h - a.w * a.h || a.name.localeCompare(b.name));
  // Try a few overall shapes and keep the one that shows everything largest on this screen.
  const size = (s: Box[]) => { const b = bounds(s); return Math.max((b.x1 - b.x0) * (tall || 1), b.y1 - b.y0); };
  const best = () => [0.6, 0.75, 0.9, 1.05, 1.2, 1.4, 1.65, 2, 2.5].map((wide) => pack(made, APART, wide)).sort((a, b) => size(a) - size(b))[0];
  // Names keep their size on screen, so a small group needs room for its name at the zoom that shows everything.
  const zoom = screen.h / size(best());
  for (const g of made) g.w = Math.max(g.w, Math.min(g.name.length * 6.8, 150) / zoom);
  const spots = best();
  const nodes: Node[] = [], byId = new Map<string, Node>();
  const add = (id: string, label: string, x: number, y: number, w: number, h: number, links: number, post?: Post) => {
    const was = before.get(id), n: Node = { id, label, post, r: w / 2, links, vx: 0, vy: 0, x: was?.x ?? x, y: was?.y ?? y, tile: { x, y, w, h } };
    nodes.push(n); byId.set(id, n);
  };
  made.forEach((g, i) => {
    const s = spots[i], dx = s.x - g.w / 2 - g.at.x0, dy = s.y - s.h / 2 + HEAD - g.at.y0;
    add(groupId(g.name), g.name, s.x, s.y - s.h / 2 + HEAD / 2 - 4, g.w, HEAD - 8, g.order.length);
    g.order.forEach((p, j) => { const t = g.tiles[j]; add(p.id, p.title, t.x + dx, t.y + dy, t.w, t.h, 1, p); });
  });
  const links: Link[] = [];
  for (const p of posts) for (const id of p.inspiredBy ?? []) { const from = byId.get(id); if (from?.post) links.push({ source: from, target: byId.get(p.id)!, kind: 'inspired' }); }
  return { nodes, links };
}
