import { useState } from 'preact/hooks';
import type { Post } from '../data/types';
import { STAT_KEYS } from '../data/types';
import { statLabel } from '../lib/edit';
import { compareGroups, hasStats, MEASURES, type MeasureKey } from '../lib/stats';
import { full, plural } from '../lib/text';
import { allPosts, designNames, isSkipped, ledTo, ourPosts, outsidePosts, pageName, pages, posts, setUi, sheet, store, ui } from '../state';
import { gaps, sequels } from '../lib/next';
import { Cover, Head, openPost, Row, Segmented, Select } from '../ui/bits';
import { inTurn, patchPosts } from '../ui/actions';
import { draftOf } from '../ui/draft';

const pageOf = (p: Post) => pages.value.get(p.page ?? '');

export function WhatWorks() {
  const u = ui.value, next = u.works === 'next';
  return (
    <div class="wrap">
      <Head title="What works" text={next ? 'Ideas drawn from your own numbers and the posts you saved.' : 'The middle result for each group. Faint bars rest on one or two posts, so treat those as hints.'}>
        <Segmented label="Show" value={u.works} options={[['results', 'Results'], ['next', 'What to make next']]} onChange={(v) => setUi({ works: v })} />
      </Head>
      {next ? <Next /> : <><Results /><Compare /></>}
    </div>
  );
}

const startIdea = (p: Partial<Post>) => (sheet.value = { t: 'edit-post', draft: draftOf({ kind: 'ours', ...p }) });

function Next() {
  const u = ui.value, measure = MEASURES[u.measure], label = measure.label.toLowerCase();
  const found = (['design', 'angle', 'format'] as const).flatMap((by) => gaps(allPosts.value, pages.value, u.measure, by, isSkipped).slice(0, by === 'angle' ? 4 : by === 'design' ? 3 : 2).map((g) => ({ ...g, by })));
  const again = sequels(allPosts.value, pages.value, u.measure).slice(0, 5);
  const unused = outsidePosts.value.filter((p) => !ledTo(p.id).length).map((post) => ({ post, v: measure.of(post, pageOf(post)) })).filter((x): x is { post: Post; v: number } => x.v != null).sort((a, b) => b.v - a.v).slice(0, 6);
  const counted = ourPosts.value.filter(hasStats).length;
  return (
    <>
      <div class="tools"><Select showLabel label="Judge by" value={u.measure} options={Object.entries(MEASURES).map(([k, m]) => [k, m.label])} onChange={(v) => setUi({ measure: v as MeasureKey })} /></div>
      <section class="group"><h3>Do it again</h3><p class="mut">{again.length ? 'Our posts that beat our usual result. Good ones for a sequel.' : counted < 5 ? `Our own winners show up here once 5 posts have numbers. ${counted ? `${counted} so far.` : 'None have them yet.'}` : 'No post of ours stands out by this measure yet.'}</p>
        {again.map(({ post, times }) => <div class="lead" key={post.id}><Row post={post} detail={`${full(times)} times our usual`} /><button onClick={() => startIdea({ title: `${post.title}, part 2`, theme: post.theme, angle: post.angle, format: post.format, keyword: post.keyword })}>Plan a sequel</button></div>)}</section>
      <section class="group"><h3>Try what we rarely do</h3><p class="mut">What does well for others by {label}, led by strong ones we have made least of.</p>
        {found.map((g) => <div class="lead" key={g.by + g.value}><div><b>{g.value}</b><span class="mut">{{ design: 'Design style. ', angle: 'Angle. ', format: 'Format. ' }[g.by]}{full(g.result)} {label} across {plural(g.from, 'saved post')}. We have made {g.made || 'none'}.{g.from < 3 && ' Only a hint.'}</span></div><button onClick={() => startIdea({ [g.by]: g.value, inspiredBy: [g.example.id] })}>Start an idea</button></div>)}
        {!found.length && <p class="mut">No saved post has the numbers for this measure.</p>}</section>
      <section class="group"><h3>Saved posts we haven’t used</h3>
        {unused.map(({ post, v }) => <div class="lead" key={post.id}><Row post={post} detail={`${pageName(post.page)}, ${full(v)} ${label}`} /><button onClick={() => startIdea({ theme: post.theme, angle: post.angle, format: post.format, inspiredBy: [post.id] })}>Start an idea</button></div>)}
        {!unused.length && <p class="mut">Every saved post with this number has already led to one of ours.</p>}</section>
    </>
  );
}

function Results() {
  const u = ui.value, measure = MEASURES[u.measure];
  const groups = compareGroups(allPosts.value, pages.value, u.measure, (p) => (u.splitBy === 'keyword' ? (p.keyword ? 'Has a comment keyword' : 'No keyword') : p[u.splitBy] || 'Not set'));
  const max = Math.max(1e-9, ...groups.flatMap((g) => [g.ours ?? 0, g.outside ?? 0]));
  const counted = ourPosts.value.filter(hasStats).length, solid = groups.filter((g) => g.oursCount >= 3 || g.outsideCount >= 3).length;
  const top = allPosts.value.map((post) => ({ post, v: measure.of(post, pageOf(post)) })).filter((x): x is { post: Post; v: number } => x.v != null).sort((a, b) => b.v - a.v).slice(0, 8);
  const bar = (v: number | null, n: number, cls: string) => v != null && (
    <div class={`bar ${cls} ${n < 3 ? 'few' : ''}`} title={`${measure.label}: ${full(v)}, from ${plural(n, 'post')}`}><i style={{ width: `${(v / max) * 100}%` }} /><b>{full(v)}</b><span class="mut">{plural(n, 'post')}</span></div>
  );
  return (
    <>
      <p class="note">{counted ? `${counted} of our posts ${counted === 1 ? 'has' : 'have'} numbers so far.` : 'None of our posts have numbers yet, so this only shows posts we saved from others.'}{solid < 2 && ' There is too little here to call a winner.'} Saved posts were picked because we liked them, so they lean toward winners.</p>
      <div class="tools">
        <Select showLabel label="Measure" value={u.measure} options={Object.entries(MEASURES).map(([k, m]) => [k, m.label])} onChange={(v) => setUi({ measure: v as MeasureKey })} />
        <Select showLabel label="Split by" value={u.splitBy} options={[['design', 'Design style'], ['keyword', 'Comment keyword'], ['theme', 'Category'], ['angle', 'Angle'], ['format', 'Format']]} onChange={(v) => setUi({ splitBy: v as typeof u.splitBy })} />
      </div>
      {u.splitBy === 'design' && <NameStyles />}
      <div class="two">
        <section><h3>{measure.label}</h3><span class="who"><i class="dot" />Saved from others<i class="dot ours" />Ours</span>
          {groups.length ? groups.map((g) => <div class="bars" key={g.key}><span>{g.key}</span><div>{u.splitBy === 'design' && <Covers design={g.key} />}{bar(g.outside, g.outsideCount, '')}{bar(g.ours, g.oursCount, 'ours')}</div></div>) : <p class="mut">No post has the numbers for this yet.</p>}
        </section>
        <section><h3>Top posts by this measure</h3><div class="rows">{top.map(({ post, v }) => <Row key={post.id} post={post} detail={pageName(post.page)} right={full(v)} />)}{!top.length && <p class="mut">Nothing to rank yet.</p>}</div></section>
      </div>
    </>
  );
}

/** The covers behind a design style, best first. */
function Covers({ design }: { design: string }) {
  const measure = MEASURES[ui.value.measure], list = allPosts.value.filter((p) => p.design === design && p.image && !isSkipped(p));
  const best = list.sort((a, b) => (measure.of(b, pageOf(b)) ?? -1) - (measure.of(a, pageOf(a)) ?? -1)).slice(0, 5);
  return best.length ? <div class="looks">{best.map((p) => <button key={p.id} aria-label={p.title} onClick={() => openPost(p.id)}><Cover post={p} /></button>)}</div> : null;
}

/** Looks at covers that have no design style yet and names each one. */
function NameStyles() {
  const todo = allPosts.value.filter((p) => p.image && !p.design && !isSkipped(p)), look = store.value?.nameDesign;
  const [done, setDone] = useState<number | null>(null), [note, setNote] = useState('');
  if (!todo.length && !note) return null;
  const go = async () => {
    const total = todo.length, found: [string, Partial<Post>][] = [];
    let failed = 0;
    setNote(''); setDone(0);
    let n = 0;
    await inTurn(todo.map((p) => [p.id, p.image!] as const), async ([id, image]) => {
      try { const design = await look!(image, designNames()); if (design) found.push([id, { design }]); else failed++; } catch { failed++; }
      setDone(++n);
    }, 3);
    if (found.length) await patchPosts(found, `${plural(found.length, 'style')} added`);
    setDone(null); setNote(failed ? `${failed} of ${plural(total, 'cover')} could not be named. Open the post to pick a style yourself.` : '');
  };
  return (
    <div class="lead"><span>{note || `${plural(todo.length, 'cover')} ${todo.length === 1 ? 'has' : 'have'} no design style yet.`}</span>
      {look && todo.length > 0 && <button disabled={done != null} onClick={go}>{done != null ? `Looking, ${done} done…` : 'Identify the styles'}</button>}</div>
  );
}

function Compare() {
  const u = ui.value;
  const mine = ourPosts.value.filter((p) => !isSkipped(p)).sort((a, b) => Number(!!b.inspiredBy) - Number(!!a.inspiredBy) || a.title.localeCompare(b.title));
  const others = [...outsidePosts.value].sort((a, b) => (b.stats?.likes ?? 0) - (a.stats?.likes ?? 0));
  const a = posts.value.get(u.compareOurs) ?? mine.find((p) => p.inspiredBy && hasStats(p)) ?? mine[0];
  const b = posts.value.get(u.compareOutside) ?? others.find((p) => a?.inspiredBy?.includes(p.id)) ?? others[0];
  if (!a || !b) return null;
  const line = (label: string, f: (p: Post) => string) => <tr key={label}><th scope="row">{label}</th><td>{f(a)}</td><td>{f(b)}</td></tr>;
  return (
    <section class="compare" id="compare"><h3>Compare two posts</h3>
      <div class="tools">
        <Select showLabel label="Ours" value={a.id} options={mine.map((p) => [p.id, p.title])} onChange={(v) => setUi({ compareOurs: v, compareOutside: '' })} />
        <Select showLabel label="Top performer" value={b.id} options={others.map((p) => [p.id, `${pageName(p.page)}: ${p.title}`])} onChange={(v) => setUi({ compareOurs: a.id, compareOutside: v })} />
      </div>
      <table><tbody>
        <tr><td /><td><Cover post={a} /></td><td><Cover post={b} /></td></tr>
        {line('Hook', (p) => p.hook || '–')}{line('Format', (p) => [p.format, p.slides && p.slides > 1 && `${p.slides} slides`].filter(Boolean).join(', ') || '–')}{line('Design style', (p) => p.design || '–')}{line('Angle', (p) => p.angle || '–')}{line('Keyword', (p) => p.keyword || '–')}
        {STAT_KEYS.filter((k) => a.stats?.[k] != null || b.stats?.[k] != null).map((k) => line(statLabel(k), (p) => full(p.stats?.[k])))}
        {(['commentRate', 'shareRate', 'likeRate'] as const).filter((k) => [a, b].some((p) => MEASURES[k].of(p, pageOf(p)) != null)).map((k) => line(MEASURES[k].label, (p) => full(MEASURES[k].of(p, pageOf(p)))))}
        {b.works && <tr><th scope="row">What to borrow</th><td colSpan={2}>{b.works}</td></tr>}
      </tbody></table>
      {!hasStats(a) && <div><button class="primary" onClick={() => (sheet.value = { t: 'edit-post', id: a.id, draft: draftOf(a) })}>Add numbers to our post</button></div>}
    </section>
  );
}
