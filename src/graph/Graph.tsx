import { useSignal } from '@preact/signals';
import type { Simulation } from 'd3-force';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity } from 'd3-zoom';
import { useEffect, useRef } from 'preact/hooks';
import type { Post } from '../data/types';
import { MEASURES, type MeasureKey } from '../lib/stats';
import { plural } from '../lib/text';
import { allPosts, groupOf, isSkipped, ledTo, pageName, pages, problem, ready, setUi, sheet, ui, type GroupBy } from '../state';
import { Cover, Dot, Icon, Numbers, Select } from '../ui/bits';
import { cover } from './covers';
import { buildModel, postSizes, simulate, type Link, type Model, type Node } from './model';
import { paint, scaleAt, type Palette } from './paint';

const DONE = ['Ready to post', 'Posted'];
const isFaint = (p: Post) => p.kind === 'ours' && !DONE.includes(p.status ?? '');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const focusOnce = (e: HTMLInputElement | null) => { if (e && !e.dataset.focused) { e.dataset.focused = 'yes'; e.focus(); } };
const matching = (q: string) => (p: Post) => [p.title, p.hook, p.keyword, p.theme, pageName(p.page)].join(' ').toLowerCase().includes(q);
const DEFAULTS = { nodeSize: 1, spread: 1, length: 1 };

export function Graph() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ fit(): void; zoomBy(k: number): void; pick(id: string): void }>(null);
  const selected = useSignal<string | null>(null);
  const query = useSignal('');
  const searching = useSignal(false);
  const settings = useSignal(false);
  const u = ui.value;

  useEffect(() => {
    const el = canvas.current!, c = el.getContext('2d')!, box = el.parentElement!;
    let w = 0, h = 0, view = { x: 0, y: 0, k: 1 }, model: Model = { nodes: [], links: [] }, sim: Simulation<Node, Link> | null = null;
    let colors: Palette, frame = 0, built = '', hovered: string | null = null, focus: string | null = null, near = new Set<string>(), fade = 0;
    /** Keeps the whole graph in view while it settles, until someone moves it by hand. */
    let follow = true;
    /** The post someone searched for. The view stays on it while the graph settles. */
    let chase: string | null = null;
    let drag: { node: Node; id: number; moved: boolean; x: number; y: number } | null = null, justDragged = false;

    const readColors = () => {
      const probe = document.createElement('i');
      el.after(probe);
      const get = (n: string) => { probe.style.color = `var(--${n})`; return getComputedStyle(probe).color; };
      colors = { bg: get('bg'), ink: get('ink'), mut: get('mut'), node: get('node'), line: get('edge'), ours: get('ours'), out: get('out'), accent: get('accent') };
      probe.remove();
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(step); };
    const step = () => {
      frame = 0;
      if (!w) return;
      let busy = false;
      if (sim && sim.alpha() > sim.alphaMin()) { sim.tick(); busy = true; }
      const goal = follow && model.nodes.length ? fitted() : chase ? centred(chase) : null;
      if (goal) {
        const t = goal, e = busy ? 0.14 : 0.3, near1 = Math.abs(t.k - view.k) < 0.002 && Math.hypot(t.x - view.x, t.y - view.y) < 0.5;
        if (!near1) { apply(view.k + (t.k - view.k) * e, view.x + (t.x - view.x) * e, view.y + (t.y - view.y) * e); busy = true; }
      }
      const want = selected.peek() ?? hovered;
      if (want && want !== focus) {
        focus = want; near = new Set([want]);
        for (const l of model.links) { if (l.source.id === want) near.add(l.target.id); if (l.target.id === want) near.add(l.source.id); }
      }
      const to = want ? 1 : 0;
      if (fade !== to) { fade = still() ? to : to ? Math.min(1, fade + 0.12) : Math.max(0, fade - 0.12); busy = true; }
      if (!fade && !want) focus = null;
      const q = query.peek().trim().toLowerCase(), hit = matching(q);
      paint(c, { w, h, dpr: devicePixelRatio || 1, view, ...model, colors, focus, near, fade, matches: q ? new Set(model.nodes.filter((n) => n.post && hit(n.post)).map((n) => n.id)) : null, nodeSize: ui.peek().nodeSize, isFaint, cover: (p) => cover(p, wake) });
      if (busy) wake();
    };

    const centred = (id: string) => { const n = model.nodes.find((x) => x.id === id), k = Math.max(view.k, 2.4); return n ? { k, x: w / 2 - n.x * k, y: h * 0.42 - n.y * k } : null; };
    const fitted = () => {
      const xs = model.nodes.map((n) => n.x), ys = model.nodes.map((n) => n.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const side = w < 600 ? 34 : 70, top = 76, bottom = 40;
      const k = Math.min(2, (w - side * 2) / (x1 - x0 || 1), (h - top - bottom) / (y1 - y0 || 1));
      return { k, x: w / 2 - ((x0 + x1) / 2) * k, y: top + (h - top - bottom) / 2 - ((y0 + y1) / 2) * k };
    };
    const at = (px: number, py: number, slack: number) => {
      const size = scaleAt(view.k) * ui.peek().nodeSize;
      let best: Node | null = null, d = slack;
      for (const n of model.nodes) { const e = Math.hypot(n.x * view.k + view.x - px, n.y * view.k + view.y - py) - n.r * size; if (e < d) { d = e; best = n; } }
      return best;
    };
    const spot = (e: { clientX: number; clientY: number }) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] as const; };

    let own = false; // True while the code, not a finger, moves the view.
    const zoomer = zoom<HTMLCanvasElement, unknown>().scaleExtent([0.15, 10]).clickDistance(8).tapDistance(12)
      .filter((e: MouseEvent & TouchEvent) => {
        if (e.type === 'wheel') return true;
        if (e.button) return false;
        if (e.touches && e.touches.length > 1) { letGo(); return true; }
        return !at(...spot(e.touches?.[0] ?? e), e.touches ? 10 : 4);
      })
      .on('zoom', (e) => { view = { x: e.transform.x, y: e.transform.y, k: e.transform.k }; if (!own) { follow = false; chase = null; } wake(); });
    const d3el = select(el).call(zoomer).on('dblclick.zoom', null);
    const apply = (k: number, x: number, y: number) => { own = true; d3el.call(zoomer.transform, zoomIdentity.translate(x, y).scale(k)); own = false; };

    const build = () => {
      if (!w || !ready.value) return;
      const s = ui.value;
      const shown = allPosts.value.filter((p) => (p.kind === 'ours' ? s.showOurs && (s.showSkipped || !isSkipped(p)) : s.showOutside));
      const measure = MEASURES[s.sizeBy], sizeOf = postSizes(shown, (p) => measure.of(p, pages.value.get(p.page ?? '')), s.sizeBy.endsWith('Rate'));
      const shape = [s.groupBy, s.sizeBy, s.showThreads, s.spread, s.length, Math.round((h / w) * 4), shown.map((p) => [p.id, groupOf(p, s.groupBy), sizeOf(p), p.inspiredBy].join('|'))].join('~');
      if (shape === built) { const by = new Map(shown.map((p) => [p.id, p])); for (const n of model.nodes) if (n.post) n.post = by.get(n.id)!; return wake(); }
      const first = !built;
      built = shape;
      model = buildModel(s.showThreads ? shown : shown.map((p) => ({ ...p, inspiredBy: undefined })), (p) => groupOf(p, s.groupBy), sizeOf, new Map(model.nodes.map((n) => [n.id, n])));
      sim = simulate(model, h / w, s);
      focus = null;
      if (selected.peek() && !model.nodes.some((n) => n.id === selected.peek())) selected.value = null;
      // The first drawing opens partly settled and finishes in view. Reduced motion skips straight to the end.
      if (still()) { sim.tick(300); sim.alpha(0); } else if (first) sim.tick(45); else sim.alpha(0.6);
      if (first || still()) { const t = fitted(); apply(t.k, t.x, t.y); }
      follow = true;
      wake();
    };

    const down = (e: PointerEvent) => {
      if (e.button || drag || !e.isPrimary) return;
      justDragged = false;
      const node = at(...spot(e), e.pointerType === 'mouse' ? 4 : 10);
      if (!node) return;
      drag = { node, id: e.pointerId, moved: false, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const letGo = () => {
      if (!drag) return;
      justDragged = drag.moved;
      drag.node.fx = drag.node.fy = null;
      sim?.alphaTarget(0);
      drag = null;
    };
    const move = (e: PointerEvent) => {
      const [px, py] = spot(e);
      if (drag && e.pointerId === drag.id) {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        drag.moved = true; follow = false; chase = null;
        drag.node.fx = (px - view.x) / view.k; drag.node.fy = (py - view.y) / view.k;
        sim?.alphaTarget(0.25); if (sim && sim.alpha() < 0.25) sim.alpha(0.25);
        return wake();
      }
      if (e.pointerType !== 'mouse') return;
      const id = at(px, py, 4)?.id ?? null;
      el.style.cursor = id ? 'pointer' : '';
      if (id !== hovered) { hovered = id; wake(); }
    };
    const leave = () => { hovered = null; wake(); };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || justDragged) { justDragged = false; return; }
      const n = at(...spot(e), 10);
      selected.value = n && n.id !== selected.peek() ? n.id : null;
      settings.value = false;
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', letGo); el.addEventListener('pointercancel', letGo);
    el.addEventListener('pointerleave', leave); el.addEventListener('click', click);

    api.current = {
      fit: () => { follow = true; chase = null; wake(); },
      zoomBy: (k) => { follow = false; chase = null; d3el.transition().duration(200).call(zoomer.scaleBy, k); },
      pick: (id) => { const t = centred(id); if (!t) return; selected.value = id; follow = false; chase = id; if (still()) apply(t.k, t.x, t.y); wake(); },
    };
    readColors();
    const size = new ResizeObserver(() => {
      const b = box.getBoundingClientRect(), r = devicePixelRatio || 1;
      if (!b.width || (b.width === w && b.height === h)) return;
      w = b.width; h = b.height; el.width = w * r; el.height = h * r;
      build(); wake();
    });
    size.observe(box);
    const theme = () => { readColors(); wake(); };
    const watch = new MutationObserver(theme), scheme = matchMedia('(prefers-color-scheme: dark)');
    watch.observe(document.documentElement, { attributes: true });
    scheme.addEventListener('change', theme);
    void document.fonts?.ready.then(wake);
    const stops = [ui.subscribe(build), allPosts.subscribe(build), pages.subscribe(build), ready.subscribe(build), selected.subscribe(wake), query.subscribe(wake)];
    return () => { stops.forEach((f) => f()); size.disconnect(); watch.disconnect(); scheme.removeEventListener('change', theme); cancelAnimationFrame(frame); };
  }, []);

  const id = selected.value, post = id ? allPosts.value.find((p) => p.id === id) : undefined;
  const group = id?.startsWith('group:') ? id.slice(6) : null;
  const members = group == null ? [] : allPosts.value.filter((p) => groupOf(p, u.groupBy) === group && (u.showSkipped || !isSkipped(p)));
  const groupPage = u.groupBy === 'page' ? members[0]?.page : undefined;
  const q = query.value.trim().toLowerCase();
  const found = q ? allPosts.value.filter((p) => (!isSkipped(p) || u.showSkipped) && matching(q)(p)) : [];
  const closeSearch = () => { searching.value = false; query.value = ''; };
  const toggle = (k: 'showOutside' | 'showOurs' | 'showThreads' | 'showSkipped', label: string, mark?: string) => (
    <label class="switch"><span>{mark && <i class={mark} />}{label}</span><input type="checkbox" role="switch" checked={u[k]} onChange={(e) => setUi({ [k]: e.currentTarget.checked })} /></label>
  );
  const slider = (k: keyof typeof DEFAULTS, label: string, min: number, max: number) => (
    <label class="slider">{label}<input type="range" min={min} max={max} step="0.05" value={u[k]} onInput={(e) => setUi({ [k]: Number(e.currentTarget.value) })} /></label>
  );

  return (
    <div class="stage">
      <canvas ref={canvas} role="img" aria-label="Graph of posts linked to their groups. The Inspiration and Our posts tabs list the same posts." />
      {problem.value ? <p class="stage-note">{problem.value}</p> : !ready.value ? <p class="stage-note">Loading your posts…</p> : !allPosts.value.length ? <p class="stage-note">Nothing here yet. Add a post to start the graph.</p> : null}
      <div class="float controls">
        {searching.value ? (
          <div class="glass find">
            <input type="search" placeholder="Find a post" aria-label="Find a post" value={query.value} ref={focusOnce} onInput={(e) => (query.value = e.currentTarget.value)} />
            <button class="icon" aria-label="Close search" onClick={closeSearch}><Icon name="close" /></button>
            {q && <div class="found">{found.slice(0, 6).map((p) => <button key={p.id} onClick={() => { api.current!.pick(p.id); closeSearch(); }}><Dot post={p} /><span>{p.title}</span></button>)}{!found.length && <p class="mut">No posts match.</p>}</div>}
          </div>
        ) : (
          <>
            <Select label="Group by" value={u.groupBy} options={[['theme', 'By category'], ['page', 'By page'], ['format', 'By format'], ['angle', 'By angle']]} onChange={(v) => { selected.value = null; setUi({ groupBy: v as GroupBy }); }} />
            <span class="gap" />
            <button class="icon" aria-label="Find a post" onClick={() => { searching.value = true; settings.value = false; }}><Icon name="search" /></button>
            <button class="icon" aria-label="Graph settings" aria-expanded={settings.value} onClick={() => { settings.value = !settings.value; selected.value = null; }}><Icon name="settings" /></button>
          </>
        )}
      </div>
      {settings.value && (
        <div class="glass menu">
          <h3>Show</h3>
          {toggle('showOutside', 'Saved posts', 'dot')}{toggle('showOurs', 'Our posts', 'dot ours')}{toggle('showThreads', 'Inspired-by links')}{toggle('showSkipped', 'Skipped ideas')}
          <h3>Display</h3>
          <Select showLabel label="Bigger dots mean more" value={u.sizeBy} options={Object.entries(MEASURES).map(([k, m]) => [k, m.label])} onChange={(v) => setUi({ sizeBy: v as MeasureKey })} />
          {slider('nodeSize', 'Dot size', 0.6, 2)}{slider('spread', 'Spread', 0.3, 3)}{slider('length', 'Link length', 0.5, 3)}
          <p class="mut">Faint dots are not ready to post yet. The smallest ones may have no number for this.</p>
          <button class="link" onClick={() => setUi(DEFAULTS)}>Restore default display</button>
        </div>
      )}
      <div class="float zoom">
        <button class="icon desk" aria-label="Zoom in" onClick={() => api.current!.zoomBy(1.6)}><Icon name="plus" /></button>
        <button class="icon desk" aria-label="Zoom out" onClick={() => api.current!.zoomBy(1 / 1.6)}><Icon name="minus" /></button>
        <button class="icon" aria-label="Show the whole graph" onClick={() => api.current!.fit()}><Icon name="fit" /></button>
      </div>
      {post && (
        <button class="glass peek" onClick={() => (sheet.value = { t: 'post', id: post.id })}>
          <Cover post={post} />
          <span>
            <span class="who"><Dot post={post} />{post.kind === 'ours' ? post.status : pageName(post.page)}</span>
            <b>{post.title}</b>
            {post.stats ? <Numbers post={post} max={3} /> : post.kind === 'ours' && <span class="mut">No numbers yet</span>}
            {ledTo(post.id).length > 0 && <span class="mut">Led to {plural(ledTo(post.id).length, 'post')} of ours</span>}
          </span>
          <Icon name="open" />
        </button>
      )}
      {group != null && (
        <div class="glass peek plain"><span><b>{group}</b><span class="mut">{[['outside', 'saved'], ['ours', 'ours']].map(([k, l]) => [members.filter((p) => p.kind === k).length, l] as const).filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(', ')}</span></span>
          {groupPage && pages.value.has(groupPage) && <button onClick={() => (sheet.value = { t: 'page', id: groupPage })}>Open page</button>}</div>
      )}
    </div>
  );
}
