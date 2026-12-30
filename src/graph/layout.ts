import { packEnclose, packSiblings } from 'd3-hierarchy';

export interface Item { id: string; r: number; group: string }
export interface Placed { id: string; x: number; y: number; group: string }
export interface Cluster { key: string; x: number; y: number; r: number }
export interface Layout { nodes: Placed[]; clusters: Cluster[]; scale: number; box: { x: number; y: number; w: number; h: number } }

interface Block { key: string; r: number; x: number; y: number; hw: number; up: number; down: number }
/** Room between the outermost posts and the edge of their pebble. */
export const RIM = 5;
const PAD = RIM + 2;

/** Pushes blocks apart until none overlap. Returns true when there was nothing left to push. */
function separate(bs: Block[], gap: number): boolean {
  let clean = true;
  for (let i = 0; i < bs.length; i++)
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      const ox = a.hw + b.hw + gap - Math.abs(a.x - b.x);
      const oy = (a.y < b.y ? a.down + b.up : a.up + b.down) + gap - Math.abs(a.y - b.y);
      if (ox <= 0.01 || oy <= 0.01) continue;
      clean = false;
      if (ox < oy) { const s = (a.x <= b.x ? -ox : ox) / 2; a.x += s; b.x -= s; }
      else { const s = (a.y <= b.y ? -oy : oy) / 2; a.y += s; b.y -= s; }
    }
  return clean;
}
const bounds = (bs: Block[]) => {
  const x0 = Math.min(...bs.map((b) => b.x - b.hw)), x1 = Math.max(...bs.map((b) => b.x + b.hw));
  const y0 = Math.min(...bs.map((b) => b.y - b.up)), y1 = Math.max(...bs.map((b) => b.y + b.down));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/**
 * Packs each group into a tight pebble, then packs the pebbles into the shape of the screen.
 * The same input always gives the same picture, so the map stays familiar between visits.
 */
export function layout(items: Item[], links: [string, string][], labelWidth: (group: string) => number, labelHeight: number, width: number, height: number): Layout {
  const groups = new Map<string, Item[]>();
  for (const i of items) groups.set(i.group, [...(groups.get(i.group) ?? []), i]);
  if (!groups.size || width <= 0 || height <= 0) return { nodes: [], clusters: [], scale: 1, box: { x: 0, y: 0, w: 1, h: 1 } };
  const packs = [...groups].map(([key, members]) => {
    const circles = [...members].sort((a, b) => b.r - a.r || (a.id < b.id ? -1 : 1)).map((m) => ({ id: m.id, r: m.r, x: 0, y: 0 }));
    packSiblings(circles);
    const e = packEnclose(circles)!;
    return { key, r: e.r, inside: circles.map((c) => ({ id: c.id, x: c.x - e.x, y: c.y - e.y })) };
  }).sort((a, b) => b.r - a.r || (a.key < b.key ? -1 : 1));

  const groupOf = new Map(items.map((i) => [i.id, i.group]));
  const pulls = links.map(([a, b]) => [groupOf.get(a), groupOf.get(b)]).filter(([a, b]) => a != null && b != null && a !== b);
  let scale = 1, best: { bs: Block[]; k: number } | null = null;
  // Labels keep their size on screen, so their size in the map depends on the zoom that fits it. A few rounds settle it.
  for (let round = 0; round < 3; round++) {
    best = null;
    for (let seed = 0; seed < 24; seed++) {
      const bs: Block[] = packs.map((p, i) => {
        const a = i * 2.39996 + seed * 0.9, d = 60 * Math.sqrt(i) * (1 + (seed % 3) * 0.3);
        return { key: p.key, r: p.r, x: (Math.cos(a) * d * width) / Math.max(width, height), y: (Math.sin(a) * d * height) / Math.max(width, height), hw: Math.max(p.r + PAD, labelWidth(p.key) / 2 / scale), up: p.r + PAD + labelHeight / scale, down: p.r + PAD };
      });
      const by = new Map(bs.map((b) => [b.key, b]));
      const gx = 0.12 * Math.min(3, height / width), gy = 0.12 * Math.min(3, width / height);
      for (let t = 0; t < 300; t++) {
        const cool = Math.max(0.12, 1 - t / 260);
        for (const b of bs) { b.x -= b.x * gx * cool; b.y -= b.y * gy * cool; }
        for (const [a, b] of pulls) { const p = by.get(a!)!, q = by.get(b!)!, dx = (q.x - p.x) * 0.004 * cool, dy = (q.y - p.y) * 0.004 * cool; p.x += dx; p.y += dy; q.x -= dx; q.y -= dy; }
        separate(bs, 5);
      }
      for (let t = 0; t < 600 && !separate(bs, 5); t++);
      const b = bounds(bs), k = Math.min(width / b.w, height / b.h);
      if (!best || k > best.k) best = { bs, k };
    }
    scale = Math.min(best!.k, 1.6);
  }
  const at = new Map(best!.bs.map((b) => [b.key, b]));
  return {
    scale, box: bounds(best!.bs),
    clusters: packs.map((p) => ({ key: p.key, r: p.r, x: at.get(p.key)!.x, y: at.get(p.key)!.y })),
    nodes: packs.flatMap((p) => p.inside.map((n) => ({ id: n.id, group: p.key, x: n.x + at.get(p.key)!.x, y: n.y + at.get(p.key)!.y }))),
  };
}
