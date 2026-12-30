import type { Post } from '../data/types';
import type { Link, Node } from './model';

export interface View { x: number; y: number; k: number }
export interface Palette { bg: string; ink: string; mut: string; node: string; line: string; ours: string; out: string; accent: string }
export interface Scene {
  w: number; h: number; dpr: number; view: View; nodes: Node[]; links: Link[]; colors: Palette;
  /** The dot under the pointer or the last one tapped. Everything not linked to it fades by `fade`, 0 to 1. */
  focus: string | null; near: Set<string>; fade: number; matches: Set<string> | null; nodeSize: number;
  isFaint(post: Post): boolean;
  cover(post: Post): CanvasImageSource | null;
}
const FONT = '"Inter", system-ui, sans-serif';

/** Dots grow slower than the zoom, so they stay small far out and close up. */
export const scaleAt = (k: number) => Math.max(0.62, Math.sqrt(k) * Math.min(1, 0.75 + k * 0.25));

export function shorten(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let t = text;
  while (t && c.measureText(t + '…').width > width) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

export function paint(c: CanvasRenderingContext2D, s: Scene) {
  const { view: v, colors, fade } = s, size = scaleAt(v.k) * s.nodeSize;
  const X = (n: Node) => n.x * v.k + v.x, Y = (n: Node) => n.y * v.k + v.y;
  const found = (n: Node) => !s.matches || s.matches.has(n.id);
  const alpha = (n: Node) => (found(n) ? 1 : 0.12) * (s.focus && !s.near.has(n.id) ? 1 - fade * 0.85 : 1);
  c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  c.clearRect(0, 0, s.w, s.h);

  const strokes = (on: boolean, color: string, width: number, opacity: number) => {
    c.beginPath();
    for (const l of s.links) {
      if ((!!s.focus && (l.source.id === s.focus || l.target.id === s.focus)) !== on) continue;
      c.moveTo(X(l.source), Y(l.source)); c.lineTo(X(l.target), Y(l.target));
    }
    c.strokeStyle = color; c.lineWidth = width; c.globalAlpha = opacity; c.stroke();
  };
  strokes(false, colors.line, 1, s.matches ? 0.3 : 1 - fade * 0.75);
  strokes(true, colors.accent, 1 + fade * 0.5, 1);

  for (const n of s.nodes) {
    const x = X(n), y = Y(n), r = n.r * size;
    if (x < -r || y < -r || x > s.w + r || y > s.h + r) continue;
    const p = n.post, a = alpha(n), color = !p ? colors.node : p.kind === 'ours' ? colors.ours : colors.out;
    // Clear the lines behind a see-through dot first, so they never show inside it.
    c.globalAlpha = 1; c.fillStyle = colors.bg; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.globalAlpha = a * (p && s.isFaint(p) ? 0.42 : 1); c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    const image = p && r > 8 ? s.cover(p) : null;
    if (image) {
      const rim = Math.max(1.5, r * 0.07);
      c.globalAlpha = a * Math.min(1, (r - 8) / 3);
      c.save(); c.beginPath(); c.arc(x, y, r - rim, 0, 7); c.clip(); c.drawImage(image, x - r, y - r, r * 2, r * 2); c.restore();
    }
    if (n.id === s.focus && fade > 0) { c.globalAlpha = fade; c.beginPath(); c.arc(x, y, r + 2.5, 0, 7); c.strokeStyle = colors.accent; c.lineWidth = 2; c.stroke(); }
  }

  // Names: groups always, posts fade in as you zoom. A name that would cover another one is left out.
  const zoomed = Math.min(1, Math.max(0, (v.k - 1.5) / 0.7));
  const rank = (n: Node) => (n.id === s.focus ? 0 : !n.post ? 1 : s.focus && s.near.has(n.id) ? 2 : 3);
  const taken: [number, number, number, number][] = [];
  c.textAlign = 'center'; c.textBaseline = 'top'; c.lineJoin = 'round';
  for (const n of [...s.nodes].sort((a, b) => rank(a) - rank(b) || b.r - a.r)) {
    const k = rank(n), show = k < 2 ? 1 : Math.max(zoomed, k === 2 ? fade : 0, s.matches && found(n) && s.matches.size < 12 ? 1 : 0);
    const x = X(n), below = Y(n) + n.r * size + 4;
    let y = below;
    if (!show || x < -60 || x > s.w + 60 || y < -20 || y > s.h) continue;
    const px = k === 0 ? 14 : n.post ? 12 : 13;
    c.font = `${n.post && k ? 400 : 500} ${px}px ${FONT}`;
    const t = shorten(c, n.label, k === 0 ? s.w - 24 : 150), w = c.measureText(t).width / 2;
    const cx = k < 2 && x > 0 && x < s.w ? Math.max(w + 8, Math.min(s.w - w - 8, x)) : x;
    const covered = () => taken.some(([a, b, d, e]) => cx - w - 4 < d && cx + w + 4 > a && y - 1 < e && y + px + 2 > b);
    if (covered()) {
      if (k > 1) continue;
      // A group keeps its name: try above the dot, and settle for below.
      y = Y(n) - n.r * size - px - 6;
      if (covered()) y = below;
    }
    taken.push([cx - w, y, cx + w, y + px + 2]);
    c.globalAlpha = show * alpha(n);
    c.strokeStyle = colors.bg; c.lineWidth = 3; c.strokeText(t, cx, y);
    c.fillStyle = n.post && k ? colors.mut : colors.ink; c.fillText(t, cx, y);
  }
  c.globalAlpha = 1;
}
