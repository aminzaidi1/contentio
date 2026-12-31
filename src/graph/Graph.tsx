import { useSignal } from '@preact/signals';
import type { Simulation } from 'd3-force';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity } from 'd3-zoom';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Post } from '../data/types';
import { MEASURES, median, shownNumber, type MeasureKey, type Shown, type SizeKey } from '../lib/stats';
import { full, plural, short } from '../lib/text';
import { allPosts, groupOf, isSkipped, ledTo, pageName, pages, problem, ready, setUi, sheet, ui, type GroupBy } from '../state';
import { Cover, Dot, Icon, Numbers, openPost, Segmented, Select } from '../ui/bits';
import { cover } from './covers';
import { buildCanvas, tileWidths } from './layout';
import { buildModel, groupId, postSizes, simulate, type Link, type Model, type Node } from './model';
import { paint, scaleAt, type Region, type View } from './paint';
import { picture } from './pictures';
import { paintTiles } from './tiles';

const DONE = ['Ready to post', 'Posted'];
const isFaint = (p: Post) => p.kind === 'ours' && !DONE.includes(p.status ?? '');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const focusOnce = (e: HTMLInputElement | null) => { if (e && !e.dataset.focused) { e.dataset.focused = 'yes'; e.focus(); } };
const matching = (q: string) => (p: Post) => [p.title, p.hook, p.keyword, p.theme, pageName(p.page)].join(' ').toLowerCase().includes(q);
const unit = (n: Shown) => (n.isRate ? `${full(n.value)} per 100` : `${short(Math.round(n.value))} ${n.key}`);
const DEFAULTS = { nodeSize: 1, spread: 1, length: 1 };

export function Graph() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const api = useRef<{ measure(): void; fit(): void; zoomBy(k: number): void; pick(id: string): void }>(null);
  const selected = useSignal<string | null>(null);
  const query = useSignal('');
  const searching = useSignal(false);
  const settings = useSignal(false);
  const u = ui.value;

  useEffect(() => {
    const el = canvas.current!, c = el.getContext('2d')!, box = el.parentElement!;
    let w = 0, h = 0, view = { x: 0, y: 0, k: 1 }, model: Model = { nodes: [], links: [] }, sim: Simulation<Node, Link> | null = null;
    let region: Region = { w: 0, h: 0 }, leads: Parameters<typeof paint>[1]['leads'] = null, clock = 0, before = 0;
    let frame = 0, built = '', hovered: string | null = null, focus: string | null = null, near = new Set<string>(), fade = 0;
    /** Keeps the whole graph in view while it settles, until someone moves it by hand. */
    let follow = true;
    /** Where the canvas was before a post was opened. Null when all of it was in view. */
    let home: View | null = null, back: View | null = null;
    let captions = new Map<string, string>(), abouts = new Map<string, string>();
    /** The post someone searched for. The view stays on it while the graph settles. */
    let chase: string | null = null;
    let drag: { node: Node; id: number; moved: boolean; x: number; y: number } | null = null, justDragged = false;

    /** Something is always moving, unless the person asked for less motion or can't see the graph. */
    const alive = () => ui.peek().motion && !still() && !document.hidden && ui.peek().tab === 'graph' && !sheet.peek();
    /** Finds the readout, which takes the bottom of a phone and the right side of a wide screen, and where its rows are. */
    const measure = () => {
      const b = el.getBoundingClientRect(), panel = log.current?.getBoundingClientRect();
      if (!b.width) return;
      const beside = !!panel && panel.width < b.width * 0.8;
      const next = !panel ? { w, h } : beside ? { w: panel.left - b.left, h } : { w, h: panel.top - b.top };
      const rows = [...(log.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].map((e) => ({ id: e.dataset.id!, r: e.getBoundingClientRect() })).filter((x) => panel && x.r.top + x.r.height / 2 > panel.top + 30 && x.r.top + x.r.height / 2 < panel.bottom - 6);
      leads = panel && rows.length ? { ids: rows.map((x) => x.id), to: beside ? [next.w, h * 0.42] : [w - 14, next.h], rows: rows.map((x) => [beside ? x.r.left - b.left - 4 : x.r.right - b.left + 4, x.r.top + x.r.height / 2 - b.top]) } : null;
      if (next.w !== region.w || next.h !== region.h) { region = next; build(); }
      wake();
    };
    const canvasView = () => ui.peek().view === 'canvas';
    const wake = () => { if (!frame) frame = requestAnimationFrame(step); };
    const step = (now: number) => {
      frame = 0;
      const moving = alive();
      // Slow movement needs only half the frames a screen can show.
      if (moving && now - before < 28 && !(sim && sim.alpha() > sim.alphaMin()) && !drag) { wake(); return; }
      if (moving) clock += Math.min(0.1, (now - before) / 1000);
      before = now;
      if (!w) return;
      let busy = false;
      if (sim && sim.alpha() > sim.alphaMin()) { sim.tick(); busy = true; }
      if (canvasView()) for (const n of model.nodes) {
        const dx = n.tile!.x - n.x, dy = n.tile!.y - n.y;
        if (Math.hypot(dx, dy) < 0.4) { n.x = n.tile!.x; n.y = n.tile!.y; } else { n.x += dx * 0.16; n.y += dy * 0.16; busy = true; }
      }
      const goal = follow && model.nodes.length ? fitted() : chase ? centred(chase) : back;
      if (goal) {
        const t = goal, e = busy ? 0.14 : 0.3, near1 = Math.abs(t.k - view.k) < 0.002 && Math.hypot(t.x - view.x, t.y - view.y) < 0.5;
        if (near1) back = null;
        else { apply(view.k + (t.k - view.k) * e, view.x + (t.x - view.x) * e, view.y + (t.y - view.y) * e); busy = true; }
      }
      const want = selected.peek() ?? hovered;
      if (want && want !== focus) {
        focus = want; near = new Set([want]);
        for (const l of model.links) { if (l.source.id === want) near.add(l.target.id); if (l.target.id === want) near.add(l.source.id); }
        // On the canvas, posts that share its look stay lit too.
        const look = canvasView() && allPosts.peek().find((p) => p.id === want)?.design;
        if (look) for (const n of model.nodes) if (n.post?.design === look) near.add(n.id);
        if (canvasView() && want.startsWith('group:')) for (const n of model.nodes) if (n.post && groupId(groupOf(n.post, ui.peek().groupBy)) === want) near.add(n.id);
      }
      const to = want ? 1 : 0;
      if (fade !== to) { fade = still() ? to : to ? Math.min(1, fade + 0.12) : Math.max(0, fade - 0.12); busy = true; }
      if (!fade && !want) focus = null;
      const q = query.peek().trim().toLowerCase(), hit = matching(q);
      const scene = { w, h, dpr: Math.min(2, devicePixelRatio || 1), region, time: clock, leads, view, ...model, focus, near, fade, matches: q ? new Set(model.nodes.filter((n) => n.post && hit(n.post)).map((n) => n.id)) : null, nodeSize: canvasView() ? 1 : ui.peek().nodeSize, isFaint, cover: (p: Post) => cover(p, wake) };
      if (canvasView()) paintTiles(c, { ...scene, picture: (p, px) => picture(p, px, wake), caption, about: (g) => abouts.get(g) ?? '' });
      else paint(c, scene);
      if (busy || moving) wake();
    };

    /** The view that puts these tiles in the middle, with a share of the space left free around them. */
    const framed = (nodes: Node[], free: number, most: number) => {
      const t = nodes.map((n) => n.tile!), x0 = Math.min(...t.map((b) => b.x - b.w / 2)), x1 = Math.max(...t.map((b) => b.x + b.w / 2)), y0 = Math.min(...t.map((b) => b.y - b.h / 2)), y1 = Math.max(...t.map((b) => b.y + b.h / 2));
      const side = 14 + region.w * free, top = 58, bottom = 62, k = Math.min(most, (region.w - side * 2) / (x1 - x0 || 1), (region.h - top - bottom) / (y1 - y0 || 1));
      return { k, x: region.w / 2 - ((x0 + x1) / 2) * k, y: top + (region.h - top - bottom) / 2 - ((y0 + y1) / 2) * k };
    };
    const centred = (id: string) => { 
      const n = model.nodes.find((x) => x.id === id);
      if (n?.tile) return framed(n.post ? [n] : model.nodes.filter((x) => x === n || (x.post && groupId(groupOf(x.post, ui.peek().groupBy)) === n.id)), n.post ? 0.16 : 0.06, n.post ? 6 : 2.4);
      const k = Math.max(view.k, 2.4); return n ? { k, x: region.w / 2 - n.x * k, y: region.h * 0.5 - n.y * k } : null; };
    const fitted = () => {
      if (canvasView()) return framed(model.nodes, 0, 2);
      const xs = model.nodes.map((n) => n.x), ys = model.nodes.map((n) => n.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const side = region.w < 600 ? 34 : 70, top = 76, bottom = 46;
      const k = Math.min(2, (region.w - side * 2) / (x1 - x0 || 1), (region.h - top - bottom) / (y1 - y0 || 1));
      return { k, x: region.w / 2 - ((x0 + x1) / 2) * k, y: top + (region.h - top - bottom) / 2 - ((y0 + y1) / 2) * k };
    };
    const at = (px: number, py: number, slack: number) => {
      if (canvasView()) {
        const x = (px - view.x) / view.k, y = (py - view.y) / view.k, inside = (n: Node, pad: number) => Math.abs(n.x - x) <= n.tile!.w / 2 + pad && Math.abs(n.y - y) <= n.tile!.h / 2 + pad;
        return model.nodes.find((n) => n.post && inside(n, 0)) ?? model.nodes.find((n) => !n.post && inside(n, slack / view.k)) ?? null;
      }
      const size = scaleAt(view.k) * ui.peek().nodeSize;
      let best: Node | null = null, d = slack;
      for (const n of model.nodes) { const e = Math.hypot(n.x * view.k + view.x - px, n.y * view.k + view.y - py) - n.r * size * (n.post ? 1 : 0.8); if (e < d) { d = e; best = n; } }
      return best;
    };
    const spot = (e: { clientX: number; clientY: number }) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] as const; };

    let own = false; // True while the code, not a finger, moves the view.
    const zoomer = zoom<HTMLCanvasElement, unknown>().scaleExtent([0.08, 10]).clickDistance(8).tapDistance(12)
      .filter((e: MouseEvent & TouchEvent) => {
        if (e.type === 'wheel') return true;
        if (e.button) return false;
        if (e.touches && e.touches.length > 1) { letGo(); return true; }
        return canvasView() || !at(...spot(e.touches?.[0] ?? e), e.touches ? 10 : 4);
      })
      .on('zoom', (e) => { view = { x: e.transform.x, y: e.transform.y, k: e.transform.k }; if (!own) { follow = false; chase = back = null; } wake(); });
    const d3el = select(el).call(zoomer).on('dblclick.zoom', null);
    const apply = (k: number, x: number, y: number) => { own = true; d3el.call(zoomer.transform, zoomIdentity.translate(x, y).scale(k)); own = false; };

    const build = () => {
      if (!region.w || !ready.value) return;
      const s = ui.value;
      const shown = allPosts.value.filter((p) => (p.kind === 'ours' ? s.showOurs && (s.showSkipped || !isSkipped(p)) : s.showOutside));
      if (s.view === 'canvas') return buildTiles(shown);
      const measure = MEASURES[s.sizeBy], sizeOf = postSizes(shown, (p) => measure.of(p, pages.value.get(p.page ?? '')), s.sizeBy.endsWith('Rate'));
      const shape = [s.groupBy, s.sizeBy, s.showThreads, s.spread, s.length, Math.round((region.h / region.w) * 4), shown.map((p) => [p.id, groupOf(p, s.groupBy), sizeOf(p), p.inspiredBy].join('|'))].join('~');
      if (shape === built) { const by = new Map(shown.map((p) => [p.id, p])); for (const n of model.nodes) if (n.post) n.post = by.get(n.id)!; return wake(); }
      const first = !model.nodes.length || !!model.nodes[0].tile;
      built = shape;
      model = buildModel(s.showThreads ? shown : shown.map((p) => ({ ...p, inspiredBy: undefined })), (p) => groupOf(p, s.groupBy), sizeOf, new Map(first ? [] : model.nodes.map((n) => [n.id, n])));
      sim = simulate(model, region.h / region.w, s);
      focus = null;
      if (selected.peek() && !model.nodes.some((n) => n.id === selected.peek())) selected.value = null;
      // The first drawing opens partly settled and finishes in view. Reduced motion skips straight to the end.
      if (still()) { sim.tick(300); sim.alpha(0); } else if (first) sim.tick(45); else sim.alpha(0.6);
      if (model.nodes.length && (first || still())) { const t = fitted(); apply(t.k, t.x, t.y); }
      follow = true;
      wake();
    };

    /** The canvas lays itself out for the whole screen, so opening a post doesn't move everything. */
    const buildTiles = (shown: Post[]) => {
      const s = ui.value, numberOf = (p: Post) => shownNumber(p, s.tileBy, pages.value.get(p.page ?? ''));
      const shape = ['canvas', s.groupBy, s.tileBy, s.showThreads, Math.round((h / w) * 4), shown.map((p) => [p.id, groupOf(p, s.groupBy), numberOf(p)?.value, p.inspiredBy].join('|'))].join('~');
      captions = new Map(shown.map((p) => { const n = numberOf(p); return [p.id, n ? unit(n) : '']; }));
      const by = new Map<string, Post[]>();
      for (const p of shown) { const g = groupOf(p, s.groupBy); by.set(g, [...(by.get(g) ?? []), p]); }
      abouts = new Map([...by].map(([g, list]) => {
        // The middle result, for whichever number most of the group has.
        const kinds = new Map<string, Shown[]>();
        for (const p of list) { const n = numberOf(p); if (n) kinds.set(n.key, [...(kinds.get(n.key) ?? []), n]); }
        const most = [...kinds.values()].sort((a, b) => b.length - a.length)[0];
        return [g, plural(list.length, 'post') + (most ? `, ${most.length === 1 ? 'one with' : 'middle result'} ${unit({ ...most[0], value: median(most.map((n) => n.value))! })}` : '')];
      }));
      if (shape === built) { const now = new Map(shown.map((p) => [p.id, p])); for (const n of model.nodes) if (n.post) n.post = now.get(n.id)!; return wake(); }
      const first = !model.nodes.length;
      built = shape; sim = null; drag = null;
      model = buildCanvas(shown.map((p) => (s.showThreads ? p : { ...p, inspiredBy: undefined })), (p) => groupOf(p, s.groupBy), tileWidths(shown, numberOf), { w, h }, new Map(model.nodes.map((n) => [n.id, n])));
      focus = null;
      if (selected.peek() && !model.nodes.some((n) => n.id === selected.peek())) selected.value = null;
      if (still()) for (const n of model.nodes) { n.x = n.tile!.x; n.y = n.tile!.y; }
      if (model.nodes.length && (first || still())) { const t = fitted(); apply(t.k, t.x, t.y); }
      follow = true; chase = null;
      wake();
    };
    const caption = (p: Post) => captions.get(p.id) ?? '';

    const down = (e: PointerEvent) => {
      if (canvasView() || e.button || drag || !e.isPrimary) return;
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
      if (canvasView()) {
        // A tap brings a post close, a second one opens it, and a tap beside it goes back to where you were.
        settings.value = false;
        if (n && n.id === selected.peek()) { if (n.post) openPost(n.id); return; }
        if (n) { if (!selected.peek()) home = follow ? null : { ...view }; api.current!.pick(n.id); }
        else if (selected.peek()) { selected.value = null; chase = null; if (home) back = home; else follow = true; wake(); }
        return;
      }
      selected.value = n && n.id !== selected.peek() ? n.id : null;
      settings.value = false;
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', letGo); el.addEventListener('pointercancel', letGo);
    el.addEventListener('pointerleave', leave); el.addEventListener('click', click);

    api.current = {
      measure,
      fit: () => { follow = true; chase = back = null; if (canvasView()) selected.value = null; wake(); },
      zoomBy: (k) => { follow = false; chase = back = null; d3el.transition().duration(200).call(zoomer.scaleBy, k, [region.w / 2, region.h / 2]); },
      pick: (id) => { const t = centred(id); if (!t) return; selected.value = id; follow = false; back = null; chase = id; if (still()) apply(t.k, t.x, t.y); wake(); },
    };
    const size = new ResizeObserver(() => {
      const b = box.getBoundingClientRect(), r = Math.min(2, devicePixelRatio || 1);
      if (!b.width || (b.width === w && b.height === h)) return;
      w = b.width; h = b.height; el.width = w * r; el.height = h * r;
      measure(); wake();
    });
    size.observe(box);
    document.addEventListener('visibilitychange', wake);
    void document.fonts?.ready.then(wake);
    const stops = [ui.subscribe(build), allPosts.subscribe(build), pages.subscribe(build), ready.subscribe(build), selected.subscribe(wake), query.subscribe(wake), sheet.subscribe(wake)];
    return () => { stops.forEach((f) => f()); size.disconnect(); document.removeEventListener('visibilitychange', wake); cancelAnimationFrame(frame); };
  }, []);

  const id = selected.value, post = id ? allPosts.value.find((p) => p.id === id) : undefined;
  const group = id?.startsWith('group:') ? id.slice(6) : null;
  const members = group == null ? [] : allPosts.value.filter((p) => groupOf(p, u.groupBy) === group && (u.showSkipped || !isSkipped(p)));
  const groupPage = u.groupBy === 'page' ? members[0]?.page : undefined;
  const q = query.value.trim().toLowerCase();
  const found = q ? allPosts.value.filter((p) => (!isSkipped(p) || u.showSkipped) && matching(q)(p)) : [];
  const measure = MEASURES[u.sizeBy], valueOf = (p: Post) => measure.of(p, pages.value.get(p.page ?? ''));
  const visible = (p: Post) => (p.kind === 'ours' ? u.showOurs && (u.showSkipped || !isSkipped(p)) : u.showOutside);
  const best = (list: Post[]) => [...list].sort((a, b) => (valueOf(b) ?? -1) - (valueOf(a) ?? -1) || (b.postNo ?? '').localeCompare(a.postNo ?? ''));
  const linked = post ? [...(post.inspiredBy ?? []).map((i) => allPosts.value.find((p) => p.id === i)).filter((p): p is Post => !!p), ...ledTo(post.id)] : [];
  const listed = (!u.list || u.view === 'canvas') && !id ? [] : post ? linked.filter(visible) : best(group != null ? members.filter(visible) : allPosts.value.filter(visible)).slice(0, 60);
  const showLog = ready.value && !problem.value && allPosts.value.length > 0 && ((u.list && u.view === 'threads') || !!id);
  useLayoutEffect(() => { api.current?.measure(); });
  useEffect(() => { log.current?.scrollTo(0, 0); }, [id]);
  const closeSearch = () => { searching.value = false; query.value = ''; };
  const toggle = (k: 'showOutside' | 'showOurs' | 'showThreads' | 'showSkipped' | 'list' | 'motion', label: string, mark?: string) => (
    <label class="switch"><span>{mark && <i class={mark} />}{label}</span><input type="checkbox" role="switch" checked={u[k]} onChange={(e) => setUi({ [k]: e.currentTarget.checked })} /></label>
  );
  const slider = (k: keyof typeof DEFAULTS, label: string, min: number, max: number) => (
    <label class="slider">{label}<input type="range" min={min} max={max} step="0.05" value={u[k]} onInput={(e) => setUi({ [k]: Number(e.currentTarget.value) })} /></label>
  );

  return (
    <div class={showLog ? 'stage split' : 'stage'}>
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
            <Select label="Group by" value={u.groupBy} options={[['theme', 'By category'], ['page', 'By page'], ['format', 'By format'], ['angle', 'By angle'], ['design', 'By design style']]} onChange={(v) => { selected.value = null; setUi({ groupBy: v as GroupBy }); }} />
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
          {u.view === 'threads' && toggle('list', 'List beside the graph')}{toggle('motion', 'Movement')}
          {u.view === 'canvas' ? <Select showLabel label="Bigger covers mean more" value={u.tileBy} options={[['auto', 'Views, or likes'], ...Object.entries(MEASURES).map(([k, m]) => [k, m.label] as [string, string])]} onChange={(v) => setUi({ tileBy: v as SizeKey })} /> : <>
          <Select showLabel label="Bigger squares mean more" value={u.sizeBy} options={Object.entries(MEASURES).map(([k, m]) => [k, m.label])} onChange={(v) => setUi({ sizeBy: v as MeasureKey })} />
          {slider('nodeSize', 'Square size', 0.6, 2)}{slider('spread', 'Spread', 0.3, 3)}{slider('length', 'Link length', 0.5, 3)}
          </>}
          <p class="mut">{u.view === 'canvas' ? 'Views is Instagram’s name for impressions. Where a post has none, its likes set the size, compared only with other posts sized by likes. Covers without a number are the smallest.' : 'Faint squares are not ready to post yet. The smallest ones may have no number for this.'}</p>
          <button class="link" onClick={() => setUi(DEFAULTS)}>Restore default display</button>
        </div>
      )}
      <div class="float modes"><Segmented label="Graph view" value={u.view} options={[['canvas', 'Canvas'], ['threads', 'Threads']]} onChange={(v) => { selected.value = null; setUi({ view: v }); }} /></div>
      <div class="float zoom">
        <button class="icon desk" aria-label="Zoom in" onClick={() => api.current!.zoomBy(1.6)}><Icon name="plus" /></button>
        <button class="icon desk" aria-label="Zoom out" onClick={() => api.current!.zoomBy(1 / 1.6)}><Icon name="minus" /></button>
        <button class="icon" aria-label="Show the whole graph" onClick={() => api.current!.fit()}><Icon name="fit" /></button>
      </div>
      {showLog && (
        <div class="log" ref={log} onScroll={() => api.current?.measure()}>
          {post ? (
            <button class="peek" data-id={post.id} onClick={() => (sheet.value = { t: 'post', id: post.id })}>
              {post.image && <Cover post={post} />}
              <span>
                <b>{post.title}</b>
                <span class="who"><Dot post={post} />{post.kind === 'ours' ? post.status : pageName(post.page)}</span>
                {post.stats ? <Numbers post={post} max={3} /> : post.kind === 'ours' && <span class="mut">No numbers yet</span>}
              </span>
              <Icon name="open" />
            </button>
          ) : group != null ? (
            <div class="logtop"><b class="lit">{group}</b><span class="mut">{[['outside', 'saved'], ['ours', 'ours']].map(([k, l]) => [members.filter((p) => p.kind === k).length, l] as const).filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(', ')}</span>
              {groupPage && pages.value.has(groupPage) && <button onClick={() => (sheet.value = { t: 'page', id: groupPage })}>Open page</button>}</div>
          ) : <div class="logtop"><b>{listed.some((p) => valueOf(p) != null) ? measure.label : 'Posts'}</b><span class="mut">{plural(allPosts.value.filter(visible).length, 'post')}</span></div>}
          {post && listed.length > 0 && <p class="mut">{[post.inspiredBy?.length && 'Inspired by', ledTo(post.id).length && `Led to ${plural(ledTo(post.id).length, 'post')} of ours`].filter(Boolean).join('. ')}</p>}
          {listed.map((p) => { const v = valueOf(p); return <button class={isFaint(p) ? 'line faint' : 'line'} key={p.id} data-id={p.id} onClick={() => api.current!.pick(p.id)}><Dot post={p} /><span>{p.title}</span><span>{v == null ? '' : u.sizeBy.endsWith('Rate') ? full(v) : short(v)}</span></button>; })}
        </div>
      )}
    </div>
  );
}
