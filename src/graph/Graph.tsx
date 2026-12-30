import { useSignal } from '@preact/signals';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { useEffect, useRef } from 'preact/hooks';
import type { Post } from '../data/types';
import { plural } from '../lib/text';
import { allPosts, groupOf, isSkipped, ledTo, pageName, pages, problem, ready, setUi, sheet, ui, type GroupBy } from '../state';
import { Cover, Dot, Icon, Numbers, Select } from '../ui/bits';
import { cover } from './covers';
import { layout, RIM, type Cluster } from './layout';
import { LABEL, paint, type Node, type Palette, type Thread } from './paint';

const DONE = ['Ready to post', 'Posted'];
const radius = (p: Post) => (p.stats?.likes ? 11 + Math.max(0, Math.log10(p.stats.likes) - 1) * 4.4 : 12);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const focusOnce = (e: HTMLInputElement | null) => { if (e && !e.dataset.focused) { e.dataset.focused = 'yes'; e.focus(); } };

export function Graph() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ fit(): void; zoomBy(k: number): void; pick(id: string | null): void }>(null);
  const selected = useSignal<string | null>(null);
  const query = useSignal('');
  const searching = useSignal(false);
  const filters = useSignal(false);
  const u = ui.value;

  useEffect(() => {
    const el = canvas.current!, c = el.getContext('2d')!, box = el.parentElement!;
    let w = 0, h = 0, view = { x: 0, y: 0, k: 1 }, fitted: { k: number; x: number; y: number } | null = null;
    let nodes: Node[] = [], threads: Thread[] = [], clusters: Cluster[] = [], hovered: string | null = null, colors: Palette, frame = 0, tween = 0, key = '';

    const readColors = () => {
      const probe = document.createElement('i');
      el.after(probe);
      const get = (n: string) => { probe.style.color = `var(--${n})`; return getComputedStyle(probe).color; };
      colors = { bg: get('bg'), ink: get('ink'), mut: get('mut'), ours: get('ours'), out: get('out'), outSoft: get('out-soft'), pebble: get('pebble') };
      probe.remove();
    };
    const draw = () => { if (!frame) frame = requestAnimationFrame(render); };
    const render = () => {
      frame = 0;
      if (!w) return;
      const id = selected.peek(), q = query.peek().trim().toLowerCase();
      let near: Set<string> | null = null;
      if (id) { near = new Set([id]); for (const t of threads) { if (t.from.id === id) near.add(t.to.id); if (t.to.id === id) near.add(t.from.id); } }
      const matches = q ? new Set(nodes.filter((n) => [n.post.title, n.post.hook, n.post.keyword, n.post.theme, pageName(n.post.page)].join(' ').toLowerCase().includes(q)).map((n) => n.id)) : null;
      paint(c, { w, h, dpr: devicePixelRatio || 1, view, nodes, threads, clusters, colors, selected: id, hovered, near, matches, cover: (p) => cover(p, draw) });
    };

    const zoomer: ZoomBehavior<HTMLCanvasElement, unknown> = zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.2, 9]).clickDistance(8).tapDistance(12)
      .on('zoom', (e) => { view = e.transform; draw(); });
    const d3el = select(el).call(zoomer).on('dblclick.zoom', null);
    const moveTo = (k: number, x: number, y: number, ms = 450) => {
      const t = zoomIdentity.translate(w / 2 - x * k, h / 2 - y * k).scale(k);
      if (ms && !still()) d3el.transition().duration(ms).call(zoomer.transform, t); else d3el.call(zoomer.transform, t);
    };
    const fit = (ms?: number) => fitted && moveTo(fitted.k, fitted.x, fitted.y, ms);

    const build = () => {
      if (!w || !ready.value) return;
      const s = ui.value;
      const shown = allPosts.value.filter((p) => (p.kind === 'ours' ? s.showOurs && (s.showSkipped || !isSkipped(p)) : s.showOutside));
      const items = shown.map((p) => ({ id: p.id, r: radius(p), group: groupOf(p, s.groupBy) }));
      const ids = new Set(items.map((i) => i.id));
      const links = shown.flatMap((p) => (p.inspiredBy ?? []).filter((i) => ids.has(i)).map((i) => [i, p.id] as [string, string]));
      c.font = `600 ${LABEL}px "Instrument Sans", system-ui, sans-serif`;
      const inset = { x: 12, top: 62, bottom: 14 };
      const l = layout(items, links, (g) => c.measureText(g).width + 10, LABEL + 12, w - inset.x * 2, h - inset.top - inset.bottom);
      const before = new Map(nodes.map((n) => [n.id, n]));
      const at = new Map(l.nodes.map((n) => [n.id, n]));
      nodes = shown.map((p, i) => ({ id: p.id, post: p, r: items[i].r, group: items[i].group, x: at.get(p.id)!.x, y: at.get(p.id)!.y, hollow: p.kind === 'ours' && !DONE.includes(p.status ?? ''), faded: isSkipped(p) }));
      const byId = new Map(nodes.map((n) => [n.id, n]));
      threads = s.showThreads ? links.map(([a, b]) => ({ from: byId.get(a)!, to: byId.get(b)! })) : [];
      if (selected.peek() && !byId.has(selected.peek()!)) selected.value = null;
      const k = Math.min(l.scale, 1.6);
      fitted = { k, x: l.box.x + l.box.w / 2, y: l.box.y + l.box.h / 2 - (inset.top - inset.bottom) / 2 / k };

      // A regroup glides to its new places. A data change just updates what is there.
      const nextKey = [s.groupBy, w, h].join(), regroup = key !== nextKey, first = !key;
      key = nextKey;
      cancelAnimationFrame(tween);
      const moves = nodes.map((n) => ({ n, x1: n.x, y1: n.y, x0: before.get(n.id)?.x ?? n.x, y0: before.get(n.id)?.y ?? n.y }));
      const start = performance.now(), ms = first || still() ? 0 : 600;
      clusters = ms ? [] : l.clusters;
      const step = (now: number) => {
        const t = ms ? Math.min(1, (now - start) / ms) : 1, e = 1 - (1 - t) ** 3;
        for (const m of moves) { m.n.x = m.x0 + (m.x1 - m.x0) * e; m.n.y = m.y0 + (m.y1 - m.y0) * e; }
        if (t > 0.7) clusters = l.clusters;
        draw();
        if (t < 1) tween = requestAnimationFrame(step);
      };
      step(start);
      if (first) fit(0); else if (regroup) fit();
    };

    const at = (px: number, py: number) => {
      const x = (px - view.x) / view.k, y = (py - view.y) / view.k, slack = 6 / view.k;
      let best: Node | null = null, d = slack;
      for (const n of nodes) { const e = Math.hypot(n.x - x, n.y - y) - n.r; if (e < d) { d = e; best = n; } }
      return { node: best, cluster: clusters.find((g) => Math.hypot(g.x - x, g.y - y) < g.r + RIM || (Math.abs(g.x - x) < 70 / view.k && y < g.y - g.r && y > g.y - g.r - 34 / view.k)) };
    };
    const point = (e: MouseEvent) => { const b = el.getBoundingClientRect(); return at(e.clientX - b.left, e.clientY - b.top); };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const { node, cluster } = point(e);
      if (node) selected.value = selected.peek() === node.id ? null : node.id;
      else if (selected.peek()) selected.value = null;
      else if (cluster) moveTo(Math.min(5, (Math.min(w, h - 90) / 2 - 16) / (cluster.r + RIM)), cluster.x, cluster.y - 14 / view.k);
      else fit();
    };
    const hover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const p = point(e);
      el.style.cursor = p.node || p.cluster ? 'pointer' : 'grab';
      if ((p.node?.id ?? null) !== hovered) { hovered = p.node?.id ?? null; draw(); }
    };
    const leave = () => { hovered = null; draw(); };
    el.addEventListener('click', click); el.addEventListener('pointermove', hover); el.addEventListener('pointerleave', leave);

    api.current = {
      fit: () => fit(), zoomBy: (k) => void d3el.transition().duration(200).call(zoomer.scaleBy, k),
      pick: (id) => { selected.value = id; const n = nodes.find((x) => x.id === id); if (n) moveTo(Math.max(view.k, 2), n.x, n.y + 60 / Math.max(view.k, 2)); },
    };
    readColors();
    const size = new ResizeObserver(() => {
      const b = box.getBoundingClientRect(), r = devicePixelRatio || 1;
      if (!b.width || (b.width === w && b.height === h)) return;
      w = b.width; h = b.height; el.width = w * r; el.height = h * r;
      build(); draw();
    });
    size.observe(box);
    const theme = () => { readColors(); draw(); };
    const watch = new MutationObserver(theme), scheme = matchMedia('(prefers-color-scheme: dark)');
    watch.observe(document.documentElement, { attributes: true });
    scheme.addEventListener('change', theme);
    void document.fonts?.ready.then(() => { key = ''; build(); });
    const stops = [
      ui.subscribe(build), allPosts.subscribe(build), pages.subscribe(build), ready.subscribe(build),
      selected.subscribe(draw), query.subscribe(draw),
    ];
    return () => { stops.forEach((f) => f()); size.disconnect(); watch.disconnect(); scheme.removeEventListener('change', theme); cancelAnimationFrame(frame); cancelAnimationFrame(tween); };
  }, []);

  const post = selected.value ? allPosts.value.find((p) => p.id === selected.value) : undefined;
  const q = query.value.trim().toLowerCase();
  const found = q ? allPosts.value.filter((p) => (!isSkipped(p) || u.showSkipped) && [p.title, p.hook, p.keyword, p.theme, pageName(p.page)].join(' ').toLowerCase().includes(q)) : [];
  const toggles = [['showOutside', 'Saved posts'], ['showOurs', 'Our posts'], ['showThreads', 'Inspiration threads'], ['showSkipped', 'Skipped ideas']] as const;

  return (
    <div class="stage">
      <canvas ref={canvas} role="img" aria-label="Map of posts in groups. The Inspiration and Our posts tabs list the same posts." />
      {problem.value ? <p class="stage-note">{problem.value}</p> : !ready.value ? <p class="stage-note">Loading your posts…</p> : !allPosts.value.length ? <p class="stage-note">Nothing here yet. Add a post to start the map.</p> : null}
      <div class="float top">
        {searching.value ? (
          <div class="glass find">
            <input type="search" placeholder="Find a post" aria-label="Find a post" value={query.value} ref={focusOnce} onInput={(e) => (query.value = e.currentTarget.value)} />
            <button class="icon" aria-label="Close search" onClick={() => { searching.value = false; query.value = ''; }}><Icon name="close" /></button>
            {q && <div class="found">{found.slice(0, 6).map((p) => <button key={p.id} onClick={() => { api.current!.pick(p.id); searching.value = false; query.value = ''; }}><Dot post={p} /><span>{p.title}</span></button>)}{!found.length && <p class="mut">No posts match.</p>}</div>}
          </div>
        ) : (
          <>
            <div class="glass"><Select label="Group by" value={u.groupBy} options={[['theme', 'By category'], ['page', 'By page'], ['format', 'By format'], ['angle', 'By angle']]} onChange={(v) => setUi({ groupBy: v as GroupBy })} /></div>
            <span class="gap" />
            <button class="glass icon" aria-label="Find a post" onClick={() => { searching.value = true; filters.value = false; }}><Icon name="search" /></button>
            <button class="glass icon" aria-label="Choose what to show" aria-expanded={filters.value} onClick={() => (filters.value = !filters.value)}><Icon name="filter" /></button>
          </>
        )}
      </div>
      {filters.value && (
        <div class="glass menu">
          {toggles.map(([k, label]) => (
            <label key={k}><input type="checkbox" checked={u[k]} onChange={(e) => setUi({ [k]: e.currentTarget.checked })} />
              {k === 'showOutside' ? <i class="dot" /> : k === 'showOurs' ? <i class="dot ours" /> : k === 'showThreads' ? <i class="thread" /> : <i class="dot off" />}{label}</label>
          ))}
          <p class="mut">Bigger circles have more likes. Outlined ones are not ready to post yet.</p>
        </div>
      )}
      <div class="float zoom">
        <button class="glass icon" aria-label="Zoom in" onClick={() => api.current!.zoomBy(1.6)}><Icon name="plus" /></button>
        <button class="glass icon" aria-label="Zoom out" onClick={() => api.current!.zoomBy(1 / 1.6)}><Icon name="minus" /></button>
        <button class="glass icon" aria-label="Show the whole map" onClick={() => api.current!.fit()}><Icon name="fit" /></button>
      </div>
      {post && (
        <button class="glass peek" onClick={() => (sheet.value = { t: 'post', id: post.id })}>
          <Cover post={post} />
          <span>
            <span class="who"><Dot post={post} />{post.kind === 'ours' ? post.status : pageName(post.page)}</span>
            <b>{post.title}</b>
            {post.stats ? <Numbers post={post} max={3} /> : <span class="mut">{post.kind === 'ours' ? 'No numbers yet' : ''}</span>}
            {ledTo(post.id).length > 0 && <span class="mut">Led to {plural(ledTo(post.id).length, 'post')} of ours</span>}
          </span>
          <Icon name="open" />
        </button>
      )}
    </div>
  );
}
