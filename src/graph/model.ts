import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation } from 'd3-force';
import type { Post } from '../data/types';

/** A dot on the graph: either a post, or the group that posts link to. */
export interface Node { id: string; label: string; post?: Post; r: number; links: number; x: number; y: number; vx: number; vy: number; fx?: number | null; fy?: number | null; /** Where it belongs on the canvas and how big it is there. The threads view has no tiles. */ tile?: { x: number; y: number; w: number; h: number } }
export interface Link { source: Node; target: Node; kind: 'group' | 'inspired' }
export interface Model { nodes: Node[]; links: Link[] }
export interface Forces { spread: number; length: number }

export const groupId = (name: string) => 'group:' + name;

const SMALLEST = 4.5, LARGEST = 12;
/** Bigger for a better result, counted against the best one there is. Plain counts use a log scale, because a few posts dwarf the rest. */
export function postSizes(posts: Post[], value: (p: Post) => number | null, isRate: boolean): (p: Post) => number {
  const scale = (v: number) => (isRate ? Math.sqrt(v) : Math.log10(1 + v / 10)), top = Math.max(0, ...posts.map((p) => value(p) ?? 0));
  return (p) => { const v = value(p); return v && top ? SMALLEST + (LARGEST - SMALLEST) * (scale(v) / scale(top)) : SMALLEST; };
}

/** Builds the dots and links. Dots that were there before keep their place, so a change flows instead of jumping. */
export function buildModel(posts: Post[], groupOf: (p: Post) => string, sizeOf: (p: Post) => number, before: Map<string, { x: number; y: number }>): Model {
  const groups = new Map<string, Node>(), byId = new Map<string, Node>();
  const names = [...new Set(posts.map(groupOf))].sort();
  const dot = (id: string, label: string, r: number, x: number, y: number, post?: Post): Node => {
    const was = before.get(id);
    return { id, label, r, links: 0, vx: 0, vy: 0, x: was?.x ?? x, y: was?.y ?? y, post };
  };
  names.forEach((name, i) => {
    const a = (i / names.length) * Math.PI * 2;
    groups.set(name, dot(groupId(name), name, 0, Math.cos(a) * 160, Math.sin(a) * 160));
  });
  const links: Link[] = [];
  posts.forEach((p, i) => {
    const g = groups.get(groupOf(p))!, a = i * 2.39996;
    const n = dot(p.id, p.title, sizeOf(p), g.x + Math.cos(a) * 40, g.y + Math.sin(a) * 40, p);
    byId.set(p.id, n);
    links.push({ source: n, target: g, kind: 'group' });
    g.links++; n.links++;
  });
  for (const p of posts) for (const id of p.inspiredBy ?? []) {
    const from = byId.get(id), to = byId.get(p.id)!;
    if (from) { links.push({ source: from, target: to, kind: 'inspired' }); from.links++; to.links++; }
  }
  for (const g of groups.values()) g.r = 9 + Math.sqrt(g.links) * 3.4;
  return { nodes: [...groups.values(), ...byId.values()], links };
}

/** `tall` is the height of the screen over its width, so the graph grows into the space there is. */
export function simulate({ nodes, links }: Model, tall: number, f: Forces): Simulation<Node, Link> {
  const pull = 0.05, narrow = Math.min(2.2, Math.max(0.45, tall));
  return forceSimulation<Node, Link>(nodes)
    .force('link', forceLink<Node, Link>(links).distance((l) => (l.kind === 'group' ? 34 + l.target.r : 110) * f.length).strength((l) => (l.kind === 'group' ? 0.6 : 0.03)))
    .force('repel', forceManyBody<Node>().strength((n) => (n.post ? -58 : -340) * f.spread).distanceMax(420))
    .force('x', forceX<Node>(0).strength(pull * narrow))
    .force('y', forceY<Node>(0).strength(pull / narrow))
    .force('collide', forceCollide<Node>((n) => n.r + (n.post ? 2.5 : 8)))
    .stop();
}
