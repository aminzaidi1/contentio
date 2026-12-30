import type { Post } from '../data/types';
import { RIM, type Cluster } from './layout';

export interface Node { id: string; post: Post; r: number; group: string; x: number; y: number; hollow: boolean; faded: boolean }
export interface Thread { from: Node; to: Node }
export interface View { x: number; y: number; k: number }
export interface Palette { bg: string; ink: string; mut: string; ours: string; out: string; outSoft: string; pebble: string }
export interface Scene {
  w: number; h: number; dpr: number; view: View; nodes: Node[]; threads: Thread[]; clusters: Cluster[];
  colors: Palette; selected: string | null; hovered: string | null; near: Set<string> | null; matches: Set<string> | null;
  cover(post: Post): CanvasImageSource | null;
}
const FONT = '"Instrument Sans", system-ui, sans-serif';
export const LABEL = 14;

/** Breaks text into at most `max` lines that fit a disc of radius `r`. */
function wrap(c: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (line && c.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  lines.push(line);
  if (lines.length <= max) return lines;
  return [...lines.slice(0, max - 1), lines[max - 1] + '…'];
}

export function clip(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let t = text;
  while (t && c.measureText(t + '…').width > width) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

export function paint(c: CanvasRenderingContext2D, s: Scene) {
  const { view: v, colors } = s;
  const X = (x: number) => x * v.k + v.x, Y = (y: number) => y * v.k + v.y;
  const lit = (id: string) => (!s.near || s.near.has(id)) && (!s.matches || s.matches.has(id));
  c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  c.clearRect(0, 0, s.w, s.h);
  const quiet = !!(s.near || s.matches);

  for (const g of s.clusters) {
    c.beginPath(); c.arc(X(g.x), Y(g.y), (g.r + RIM) * v.k, 0, 7);
    c.fillStyle = colors.pebble; c.fill();
  }

  // Threads bow toward the middle of the map, so they read as a bundle instead of a scribble.
  c.lineCap = 'round';
  for (const t of s.threads) {
    const on = !!s.selected && (t.from.id === s.selected || t.to.id === s.selected);
    const x1 = X(t.from.x), y1 = Y(t.from.y), x2 = X(t.to.x), y2 = Y(t.to.y);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, bend = 0.16;
    const g = c.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, colors.out); g.addColorStop(1, colors.ours);
    c.strokeStyle = g; c.lineWidth = on ? 2.25 : 1.25; c.globalAlpha = on ? 1 : quiet ? 0.06 : 0.55;
    c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(mx - (y2 - y1) * bend, my + (x2 - x1) * bend, x2, y2); c.stroke();
  }

  for (const n of s.nodes) {
    const x = X(n.x), y = Y(n.y), r = n.r * v.k;
    if (x < -r || y < -r || x > s.w + r || y > s.h + r) continue;
    const color = n.post.kind === 'ours' ? colors.ours : colors.out;
    c.globalAlpha = lit(n.id) ? (n.faded ? 0.5 : 1) : 0.13;
    const image = s.cover(n.post), rim = Math.min(3, Math.max(1.25, r * 0.09));
    c.beginPath(); c.arc(x, y, r - 0.5, 0, 7);
    if (image) {
      c.fillStyle = color; c.fill();
      c.save(); c.beginPath(); c.arc(x, y, r - rim - 0.5, 0, 7); c.clip();
      c.drawImage(image, x - r, y - r, r * 2, r * 2); c.restore();
    } else if (n.hollow || n.post.kind !== 'ours') {
      c.fillStyle = n.hollow ? colors.bg : colors.outSoft; c.fill();
      c.beginPath(); c.arc(x, y, r - rim / 2 - 0.5, 0, 7); c.strokeStyle = color; c.lineWidth = rim; c.stroke();
    } else { c.fillStyle = color; c.fill(); }
    if (!image && r > 25) {
      const size = Math.min(15, Math.max(9, r / 4));
      c.font = `600 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = n.hollow || n.post.kind !== 'ours' ? colors.ink : '#fff';
      const lines = wrap(c, n.post.title, r * 1.5, Math.max(2, Math.floor((r * 1.25) / (size * 1.15))));
      lines.forEach((l, i) => c.fillText(clip(c, l, r * 1.66), x, y + (i - (lines.length - 1) / 2) * size * 1.15));
    }
    if (n.id === s.selected || n.id === s.hovered) {
      c.globalAlpha = 1; c.beginPath(); c.arc(x, y, r + 3.5, 0, 7);
      c.strokeStyle = colors.ink; c.lineWidth = n.id === s.selected ? 2.5 : 1.5; c.stroke();
    }
  }

  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  c.font = `600 ${LABEL}px ${FONT}`;
  for (const g of s.clusters) {
    const x = X(g.x), y = Y(g.y - g.r - RIM) - 7;
    if (y < -20 || y > s.h + 20) continue;
    c.globalAlpha = quiet && !s.nodes.some((n) => n.group === g.key && lit(n.id)) ? 0.25 : 1;
    c.strokeStyle = colors.bg; c.lineWidth = 5; c.strokeText(g.key, x, y);
    c.fillStyle = colors.ink; c.fillText(g.key, x, y);
  }

  const h = s.hovered && s.hovered !== s.selected ? s.nodes.find((n) => n.id === s.hovered) : null;
  if (h) {
    c.globalAlpha = 1; c.font = `500 13px ${FONT}`;
    const t = clip(c, h.post.title, 260), w = c.measureText(t).width + 20;
    const x = Math.max(6, Math.min(s.w - w - 6, X(h.x) - w / 2)), up = Y(h.y) - h.r * v.k - 38, y = up < 6 ? Y(h.y) + h.r * v.k + 10 : up;
    c.beginPath(); c.roundRect(x, y, w, 28, 8); c.fillStyle = colors.ink; c.fill();
    c.fillStyle = colors.bg; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(t, x + 10, y + 14.5);
  }
  c.globalAlpha = 1;
}
