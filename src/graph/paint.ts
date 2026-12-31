import type { Post } from '../data/types';
import type { Link, Node } from './model';

export interface View { x: number; y: number; k: number }
/** The part of the canvas the graph may use. The rest belongs to the readout. */
export interface Region { w: number; h: number }
export interface Scene {
  w: number; h: number; dpr: number; region: Region; view: View; nodes: Node[]; links: Link[];
  /** Seconds, for the slow movement. Stands still when it doesn't change. */
  time: number;
  /** The post under the pointer or the last one tapped. Everything not linked to it fades by `fade`, 0 to 1. */
  focus: string | null; near: Set<string>; fade: number; matches: Set<string> | null; nodeSize: number;
  /** Thin lines from posts to the point where the readout lists them, then on to each of its rows. */
  leads: { ids: string[]; to: [number, number]; rows: [number, number][] } | null;
  isFaint(post: Post): boolean;
  cover(post: Post): CanvasImageSource | null;
}
export const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const TAU = Math.PI * 2;

/** Marks grow slower than the zoom, so they stay small far out and close up. */
export const scaleAt = (k: number) => Math.max(0.62, Math.sqrt(k) * Math.min(1, 0.75 + k * 0.25));

export function shorten(c: CanvasRenderingContext2D, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let t = text;
  while (t && c.measureText(t + '…').width > width) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

/** A steady number from 0 to 1 for a name, so every thread keeps its own bend. */
const seeds = new Map<string, number>();
export function seedOf(s: string): number {
  let v = seeds.get(s);
  if (v === undefined) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); v = ((h ^ (h >>> 13)) >>> 0) / 2 ** 32; seeds.set(s, v); }
  return v;
}
export const DUST = Float32Array.from({ length: 1024 }, (_, i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); });

let halo: HTMLCanvasElement | null = null;
export function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, opacity: number) {
  if (!halo) {
    halo = document.createElement('canvas'); halo.width = halo.height = 128;
    const g = halo.getContext('2d')!, f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    f.addColorStop(0, '#fff'); f.addColorStop(0.18, '#ffffff8c'); f.addColorStop(0.5, '#ffffff24'); f.addColorStop(1, '#fff0');
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
  }
  c.globalAlpha = opacity; c.drawImage(halo, x - r, y - r, r * 2, r * 2);
}

export function paint(c: CanvasRenderingContext2D, s: Scene) {
  const { view: v, fade, time, region } = s, size = scaleAt(v.k) * s.nodeSize;
  const X = (n: Node) => n.x * v.k + v.x, Y = (n: Node) => n.y * v.k + v.y;
  const found = (n: Node) => !s.matches || s.matches.has(n.id);
  const alpha = (n: Node) => (found(n) ? 1 : 0.14) * (s.focus && !s.near.has(n.id) ? 1 - fade * 0.8 : 1);
  const busy = s.links.length > 450; // A big graph gets plainer threads, so it still moves on a phone.
  c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, s.w, s.h);
  c.save(); c.beginPath(); c.rect(0, 0, region.w, region.h); c.clip();
  c.strokeStyle = c.fillStyle = '#fff'; c.lineCap = 'round';
  c.globalCompositeOperation = 'lighter';

  // Threads: strands twisted around one bent line, loose at the start and tight at the post.
  const thread = (l: Link, strand: number, strands: number, fine: boolean) => {
    const ax = X(l.source), ay = Y(l.source), bx = X(l.target), by = Y(l.target);
    // Group links are stored from post to group. Draw them outward from the group.
    const out = l.kind === 'group', x0 = out ? bx : ax, y0 = out ? by : ay, x1 = out ? ax : bx, y1 = out ? ay : by;
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, h = seedOf(l.source.id + l.target.id);
    const pad = d * 0.35;
    if (Math.max(x0, x1) < -pad || Math.min(x0, x1) > region.w + pad || Math.max(y0, y1) < -pad || Math.min(y0, y1) > region.h + pad) return;
    const nx = -dy / d, ny = dx / d, bend = d * ((h - 0.5) * (out ? 0.7 : 0.5) + Math.sin(time * 0.35 + h * TAU) * 0.035);
    const mx = (x0 + x1) / 2 + nx * bend, my = (y0 + y1) / 2 + ny * bend;
    const wide = (out ? Math.min(15, d * 0.12) : Math.min(5, d * 0.03)) * Math.min(1.5, size), turns = Math.min(9, Math.max(1.5, d / 60));
    const steps = strands < 2 ? (busy ? 7 : 16) : Math.round(turns * (fine ? 20 : 11));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, w = 1 - u, a = strands < 2 ? 0 : (out ? w : Math.sin(u * Math.PI)) * wide * Math.sin(u * turns * TAU + (strand / strands) * TAU + h * 9 - time * 0.9);
      const x = w * w * x0 + 2 * w * u * mx + u * u * x1 + nx * a, y = w * w * y0 + 2 * w * u * my + u * u * y1 + ny * a;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
  };
  const isOn = (l: Link) => !!s.focus && (l.source.id === s.focus || l.target.id === s.focus);
  const dim = s.matches ? 0.25 : 1 - fade * 0.78;
  const pull = (links: Link[], strands: number, width: number, opacity: number, only?: number, fine = false) => {
    if (!links.length || opacity <= 0) return;
    for (let i = only ?? 0; i < (only === undefined ? strands : only + 1); i++) { c.beginPath(); for (const l of links) thread(l, i, only === undefined ? strands : 1, fine); c.lineWidth = width; c.globalAlpha = opacity; c.stroke(); }
  };
  const on = s.links.filter(isOn), off = s.links.filter((l) => !isOn(l));
  const groups = off.filter((l) => l.kind === 'group'), done = groups.filter((l) => !l.source.post || !s.isFaint(l.source.post)), open = groups.filter((l) => l.source.post && s.isFaint(l.source.post));
  const loose = off.filter((l) => l.kind === 'inspired'), strands = busy ? 1 : 5;
  pull(done, strands, 0.7, 0.34 * dim); pull(done, 1, 7, 0.06 * dim, 0);
  pull(open, Math.max(1, strands - 2), 0.6, 0.15 * dim);
  pull(loose, busy ? 1 : 2, 0.6, 0.2 * dim);
  pull(on, 6, 0.9, 0.4 + fade * 0.35, undefined, true); pull(on, 1, 7, 0.1 * fade, 0);

  // Groups: uneven rings around a bright core, with dust.
  for (const n of s.nodes) {
    if (n.post) continue;
    const x = X(n), y = Y(n), r = n.r * size, a = alpha(n), h = seedOf(n.id);
    if (x < -r * 2 || y < -r * 2 || x > region.w + r * 2 || y > region.h + r * 2) continue;
    glow(c, x, y, r * 2.1, 0.3 * a);
    glow(c, x, y, r * 0.6, 0.75 * a);
    const rings = busy ? 3 : Math.min(9, 4 + Math.round(n.links / 3));
    c.beginPath();
    for (let i = 1; i <= rings; i++) {
      const q = r * (0.32 + 0.68 * (i / rings)), t = time * (0.22 + 0.05 * i) * (h > 0.5 ? 1 : -1) + h * TAU;
      for (let j = 0; j <= 40; j++) {
        const g = (j / 40) * TAU, e = q * (1 + 0.09 * Math.sin(2 * g + t + i * 0.35) + 0.05 * Math.sin(3 * g - t * 0.7 + h * 5));
        const px = x + Math.cos(g) * e + Math.sin(t * 0.5 + i) * r * 0.03, py = y + Math.sin(g) * e * 0.92;
        if (j) c.lineTo(px, py); else c.moveTo(px, py);
      }
    }
    c.lineWidth = 0.7; c.globalAlpha = 0.3 * a; c.stroke();
    const specks = busy ? 24 : Math.min(150, 40 + n.links * 7), first = Math.floor(h * 800);
    c.globalAlpha = 0.42 * a;
    for (let i = 0; i < specks; i++) {
      const p = DUST[(first + i * 2) & 1023], o = DUST[(first + i * 2 + 1) & 1023], g = p * TAU + time * (0.05 + 0.12 * (1 - o)), e = r * (0.2 + 1.35 * o * o + 0.25 * p);
      c.fillRect(x + Math.cos(g) * e, y + Math.sin(g) * e * 0.94, 1, 1);
    }
  }

  // Now and then a spark runs from a group to one of its posts.
  if (!busy && time) {
    for (const l of groups) {
      const h = seedOf(l.source.id), u = ((time * 0.16 + h * 7) % 3.2);
      if (u > 1 || !found(l.source)) continue;
      const x0 = X(l.target), y0 = Y(l.target), x1 = X(l.source), y1 = Y(l.source), dx = x1 - x0, dy = y1 - y0, b = seedOf(l.source.id + l.target.id);
      const bend = (b - 0.5) * 0.7 + Math.sin(time * 0.35 + b * TAU) * 0.035, mx = (x0 + x1) / 2 - dy * bend, my = (y0 + y1) / 2 + dx * bend, w = 1 - u;
      glow(c, w * w * x0 + 2 * w * u * mx + u * u * x1, w * w * y0 + 2 * w * u * my + u * u * y1, 6 * Math.sin(u * Math.PI) + 1, 0.8 * alpha(l.source) * dim);
    }
  }
  c.globalCompositeOperation = 'source-over';

  // Thin lines that run from the posts in the list to the list.
  if (s.leads) {
    const [tx, ty] = s.leads.to, want = new Set(s.leads.ids);
    c.beginPath();
    for (const n of s.nodes) if (want.has(n.id)) { const x = X(n), y = Y(n); if (x > 0 && y > 0 && x < region.w && y < region.h) { c.moveTo(x, y); c.lineTo(tx, ty); } }
    c.lineWidth = 0.6; c.globalAlpha = 0.34; c.stroke();
  }

  // Posts: a filled square is ours, an empty one is saved from someone else.
  for (const n of s.nodes) {
    const p = n.post;
    if (!p) continue;
    const x = X(n), y = Y(n), r = n.r * size * 0.78, a = alpha(n) * (s.isFaint(p) ? 0.45 : 1);
    if (x < -r * 3 || y < -r * 3 || x > region.w + r * 3 || y > region.h + r * 3) continue;
    c.globalCompositeOperation = 'lighter';
    glow(c, x, y, r * 3.2, (s.isFaint(p) ? 0.12 : 0.4) * a);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(x - r, y - r, r * 2, r * 2);
    c.fillStyle = '#fff';
    const image = r > 8 ? s.cover(p) : null;
    if (image) { c.globalAlpha = a * Math.min(1, (r - 8) / 3); c.drawImage(image, x - r, y - r, r * 2, r * 2); }
    c.globalAlpha = a; c.lineWidth = 1.1; c.strokeRect(x - r, y - r, r * 2, r * 2);
    if (p.kind === 'ours' && !image) { c.fillRect(x - r, y - r, r * 2, r * 2); }
    if (n.id === s.focus && fade > 0) { const q = r + 5; c.globalAlpha = fade; c.lineWidth = 1; c.strokeRect(x - q, y - q, q * 2, q * 2); }
  }

  // Names: the chosen one is black on white. Groups always show, posts fade in as you zoom, and a name that would cover another one waits for a closer look.
  const zoomed = Math.min(1, Math.max(0, (v.k - 1.5) / 0.7));
  const rank = (n: Node) => (n.id === s.focus ? 0 : !n.post ? 1 : s.focus && s.near.has(n.id) ? 2 : 3);
  const taken: [number, number, number, number][] = [];
  const free = (b: [number, number, number, number]) => !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
  c.textAlign = 'left'; c.textBaseline = 'middle';
  for (const n of [...s.nodes].sort((a, b) => rank(a) - rank(b) || b.r - a.r)) {
    const k = rank(n), show = k < 2 ? 1 : Math.max(zoomed, k === 2 ? fade : 0, s.matches && found(n) && s.matches.size < 12 ? 1 : 0), x = X(n), y = Y(n), r = n.r * size;
    if (!show || x < -60 || x > region.w + 60 || y < -20 || y > region.h + 20) continue;
    const block = k === 0, px = 11;
    c.font = `${k < 2 ? 600 : 400} ${px}px ${FONT}`;
    const t = shorten(c, n.label, Math.min(region.w - 24, k === 0 ? 300 : 170)), w = c.measureText(t).width;
    const box = (cx: number, cy: number): [number, number, number, number] => { const l = k < 2 && x > 0 && x < region.w ? Math.max(6, Math.min(region.w - w - 14, cx)) : cx; return [l, cy - 9, l + w + 8, cy + 9]; };
    const tries = k === 0 ? [box(x + r * 0.78 + 4, y - r * 0.78 - 18)] : n.post ? [box(x + r * 0.78 + 4, y - r * 0.78 - 6), box(x + r * 0.78 + 4, y + r * 0.78 + 8), box(x - r * 0.78 - w - 12, y - r * 0.78 - 6)] : [box(x - w / 2 - 4, y + r + 11), box(x - w / 2 - 4, y - r - 11), box(x + r + 2, y), box(x - r - w - 10, y)];
    const at = tries.find((b) => free(b) && (k < 2 || b[2] < region.w)) ?? (k === 0 ? tries[0] : null);
    if (!at) continue;
    taken.push(at);
    const a = show * alpha(n);
    if (block) { c.globalAlpha = a; c.fillStyle = '#fff'; c.fillRect(at[0], at[1], at[2] - at[0], at[3] - at[1]); c.fillStyle = '#000'; }
    else { c.globalAlpha = a; c.strokeStyle = '#000'; c.lineWidth = 3.5; c.lineJoin = 'round'; c.strokeText(t, at[0] + 4, (at[1] + at[3]) / 2 + 0.5); c.fillStyle = k < 3 ? '#fff' : '#b8b8b8'; }
    c.fillText(t, at[0] + 4, (at[1] + at[3]) / 2 + 0.5);
  }
  c.restore();

  // On to the rows of the list.
  if (s.leads?.rows.length) {
    const [tx, ty] = s.leads.to, ys = s.leads.rows.map((r) => r[1]);
    c.strokeStyle = '#fff'; c.lineWidth = 0.8; c.globalAlpha = 0.42; c.beginPath();
    c.moveTo(tx, Math.min(ty, ...ys)); c.lineTo(tx, Math.max(ty, ...ys));
    for (const [x, y] of s.leads.rows) { c.moveTo(tx, y); c.lineTo(x, y); }
    c.stroke();
  }
  c.globalAlpha = 1;
}
