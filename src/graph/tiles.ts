import type { Post } from '../data/types';
import type { Link, Node } from './model';
import { DUST, FONT, glow, seedOf, shorten, type Scene } from './paint';

export interface TileScene extends Scene {
  picture(post: Post, pixels: number): HTMLCanvasElement | null;
  /** The number a tile was sized by, such as "61.2K likes". */
  caption(post: Post): string;
  /** A line under a group's name. */
  about(group: string): string;
}
const TAU = Math.PI * 2;

/** Breaks a title into lines that fit. The last one ends in … when there is more. */
function wrap(c: CanvasRenderingContext2D, text: string, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (!line || c.measureText(next).width <= width) line = next; else { lines.push(line); line = word; }
  }
  lines.push(line);
  const cut = lines.length > most;
  return lines.slice(0, most).map((l, i) => shorten(c, cut && i === most - 1 ? l + '…' : l, width));
}

/** The canvas: every cover in view at once, in groups, with a lit thread from each saved post to the posts it led to. */
export function paintTiles(c: CanvasRenderingContext2D, s: TileScene) {
  const { view: v, fade, time, region } = s, k = v.k;
  const X = (n: Node) => n.x * k + v.x + (n.post ? Math.sin(time * 0.45 + seedOf(n.id) * TAU) * 2.2 * k : 0), Y = (n: Node) => n.y * k + v.y + (n.post ? Math.cos(time * 0.38 + seedOf(n.id) * 9) * 2.2 * k : 0);
  const found = (n: Node) => !s.matches || !n.post || s.matches.has(n.id);
  const alpha = (n: Node) => (found(n) ? 1 : 0.1) * (s.focus && !s.near.has(n.id) ? 1 - fade * 0.8 : 1);
  c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, s.w, s.h);
  c.save(); c.beginPath(); c.rect(0, 0, region.w, region.h); c.clip();

  // Dust, further away than the tiles, so it moves less.
  c.fillStyle = '#fff';
  for (let i = 0; i < 110; i++) {
    const a = DUST[i * 3], b = DUST[i * 3 + 1], d = 0.12 + 0.2 * DUST[i * 3 + 2], wrapped = (q: number, m: number) => ((q % m) + m) % m;
    c.globalAlpha = 0.12 + 0.3 * d * (1 + Math.sin(time * 0.8 + a * 40)); c.fillRect(wrapped(a * region.w + v.x * d + time * d * 6, region.w), wrapped(b * region.h + v.y * d, region.h), 1.2, 1.2);
  }

  // Threads run bright behind the tiles and faint across them, so they can be followed without hiding a cover. Those of the chosen post go in front, on a dark edge.
  const lines = (list: Link[], strands: number, opacity: number, where: 'under' | 'over' | 'front') => {
    for (const l of list) {
      const ax = X(l.source), ay = Y(l.source), bx = X(l.target), by = Y(l.target), dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, seed = seedOf(l.source.id + l.target.id);
      const edge = (n: Node) => { const w = (n.tile!.w * k * s.nodeSize) / 2, h = (n.tile!.h * k * s.nodeSize) / 2; return Math.min(w / (Math.abs(dx) || 1e-6), h / (Math.abs(dy) || 1e-6)); };
      const from = Math.min(0.9, edge(l.source)), to = Math.max(from, 1 - Math.min(0.9, edge(l.target)));
      const x0 = ax + dx * from, y0 = ay + dy * from, x1 = ax + dx * to, y1 = ay + dy * to, bend = d * (seed - 0.5) * 0.4, nx = -dy / d, ny = dx / d, mx = (x0 + x1) / 2 + nx * bend, my = (y0 + y1) / 2 + ny * bend;
      const at = (u: number, off: number) => { const w = 1 - u; return [w * w * x0 + 2 * w * u * mx + u * u * x1 + nx * off, w * w * y0 + 2 * w * u * my + u * u * y1 + ny * off] as const; };
      const o = opacity * (found(l.source) && found(l.target) ? 1 : 0.15), wide = Math.min(5, d * 0.03), turns = Math.min(8, Math.max(1.5, d / 70)), steps = Math.round(turns * 12);
      c.lineCap = 'round';
      if (where === 'front') { c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, x1, y1); c.strokeStyle = '#000'; c.lineWidth = wide * 2 + 4; c.globalAlpha = 0.55 * o; c.stroke(); }
      c.strokeStyle = '#fff'; c.lineWidth = 1; c.globalAlpha = o; c.beginPath();
      for (let i = 0; i < strands; i++) for (let j = 0; j <= steps; j++) { const u = j / steps, [px, py] = at(u, Math.sin(u * Math.PI) * wide * Math.sin(u * turns * TAU + (i / strands) * TAU - time * 0.9 + seed * 9)); if (j) c.lineTo(px, py); else c.moveTo(px, py); }
      c.stroke();
      // An empty square where the idea came from, a full one where it went.
      if (where !== 'under') for (const [px, py, fill] of [[x0, y0, false], [x1, y1, true]] as const) { c.globalAlpha = Math.min(1, o * 3); c.fillStyle = fill ? '#fff' : '#000'; c.fillRect(px - 3.5, py - 3.5, 7, 7); c.lineWidth = 1.3; c.strokeRect(px - 3.5, py - 3.5, 7, 7); }
      if (where !== 'over' && time) { const u = (time * 0.2 + seed * 5) % 1.6; if (u < 1) { const [px, py] = at(u, 0); glow(c, px, py, 9, o); } }
    }
  };
  const isOn = (l: Link) => !!s.focus && (l.source.id === s.focus || l.target.id === s.focus);
  const off = s.links.filter((l) => !isOn(l)), calm = s.focus ? 1 - fade * 0.85 : 1;
  lines(off, 3, 0.85 * calm, 'under');

  const drawn = [...s.nodes].sort((a, b) => Number(a.id === s.focus) - Number(b.id === s.focus));
  for (const n of drawn) {
    const p = n.post;
    if (!p) continue;
    const w = n.tile!.w * k * s.nodeSize, h = n.tile!.h * k * s.nodeSize, x = X(n) - w / 2, y = Y(n) - h / 2, a = alpha(n), ours = p.kind === 'ours';
    if (x > region.w || y > region.h || x + w < 0 || y + h < 0) continue;
    const on = n.id === s.focus ? fade : 0;
    if (on) glow(c, x + w / 2, y + h / 2, h * 0.95, 0.35 * on);
    c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(x, y, w, h);
    const image = s.picture(p, w * s.dpr);
    c.globalAlpha = a;
    if (image) {
      // Tiles share one shape. A cover with another shape is shown whole, not cut.
      const f = Math.min(w / image.width, h / image.height), iw = image.width * f, ih = image.height * f;
      c.imageSmoothingQuality = 'high';
      if (iw < w - 1 || ih < h - 1) { c.fillStyle = '#0d0d0d'; c.fillRect(x, y, w, h); }
      c.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    } else {
      c.fillStyle = ours ? '#1c1c1c' : '#000'; c.fillRect(x, y, w, h);
      const px = w * 0.125;
      if (px >= 5) {
        c.font = `500 ${px}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillStyle = s.isFaint(p) ? '#8a8a8a' : '#e6e6e6';
        const pad = w * 0.09;
        wrap(c, p.hook || p.title, w - pad * 2, 6).forEach((l, i) => c.fillText(l, x + pad, y + pad + i * px * 1.28));
      }
    }
    // The same signs as everywhere else: a full light edge is ours, a thin grey one is saved.
    c.strokeStyle = ours ? '#fff' : '#6a6a6a'; c.globalAlpha = a * (s.isFaint(p) ? 0.4 : 1); c.lineWidth = ours && w > 34 ? 1.4 : 0.9; c.strokeRect(x, y, w, h);
    if (on) { c.globalAlpha = on; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(x - 5, y - 5, w + 10, h + 10); }
    const text = s.caption(p);
    if (text && w >= 38) {
      const px = Math.min(13, Math.max(9, w * 0.085));
      c.font = `600 ${px}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle';
      const short = c.measureText(text).width + 8 > w ? text.split(' ')[0] : text, tw = c.measureText(short).width + px * 0.8, th = px * 1.65;
      if (tw <= w + 1) { c.globalAlpha = a; c.fillStyle = '#000'; c.fillRect(x, y + h - th, tw, th); c.fillStyle = '#fff'; c.fillText(short, x + px * 0.4, y + h - th / 2 + 0.5); }
    }
  }

  lines(off, 1, 0.3 * calm, 'over');
  lines(s.links.filter(isOn), 4, 0.62 + 0.38 * fade, 'front');

  // Group names stay readable at any zoom, and the second line waits until there is room. A name is cut only where it would run into another.
  const names = s.nodes.filter((n) => !n.post).map((n) => ({ n, x: X(n) - (n.tile!.w * k) / 2, y: Y(n) }));
  for (const n of s.nodes) {
    if (n.post) continue;
    const w = n.tile!.w * k, x = X(n) - w / 2, y = Y(n) + (n.tile!.h / 2) * k - 5, a = alpha(n), about = s.about(n.label);
    if (x > region.w || x + w < 0 || y < 0 || y > region.h + 30) continue;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round'; c.strokeStyle = '#000';
    const px = Math.min(15, Math.max(10, w * 0.055));
    const put = (t: string, weight: number, size: number, color: string, tx: number, ty: number) => { c.font = `${weight} ${size}px ${FONT}`; const inView = x < region.w - 30 && x + w > 0 && k < 1, next = Math.min(inView ? Math.max(region.w - 6, x + w) : Infinity, ...names.filter((m) => m.x > x + 4 && Math.abs(m.y - Y(n)) < 16).map((m) => m.x - 8)), cut = shorten(c, t, Math.max(w, next - x)); c.lineWidth = 4; c.globalAlpha = a; c.strokeText(cut, tx, ty); c.fillStyle = color; c.fillText(cut, tx, ty); };
    const two = n.tile!.h * k > px * 2.1;
    put(n.label, 600, px, '#fff', x, two ? y - px * 1.05 : y);
    if (two) put(about, 400, px * 0.8, '#a8a8a8', x, y);
  }
  c.restore();
  c.globalAlpha = 1;
}
