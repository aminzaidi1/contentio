import type { Post } from '../data/types';
import { STAT_KEYS } from '../data/types';
import { statLabel } from '../lib/edit';
import { compareGroups, hasStats, MEASURES, type MeasureKey } from '../lib/stats';
import { full, plural } from '../lib/text';
import { allPosts, isSkipped, ourPosts, outsidePosts, pageName, pages, posts, setUi, sheet, ui } from '../state';
import { Cover, Head, Row, Select } from '../ui/bits';
import { draftOf } from '../ui/draft';

const pageOf = (p: Post) => pages.value.get(p.page ?? '');

export function WhatWorks() {
  const u = ui.value, measure = MEASURES[u.measure];
  const groups = compareGroups(allPosts.value, pages.value, u.measure, (p) => (u.splitBy === 'keyword' ? (p.keyword ? 'Has a comment keyword' : 'No keyword') : p[u.splitBy] || 'Not set'));
  const max = Math.max(1e-9, ...groups.flatMap((g) => [g.ours ?? 0, g.outside ?? 0]));
  const counted = ourPosts.value.filter(hasStats).length, solid = groups.filter((g) => g.oursCount >= 3 || g.outsideCount >= 3).length;
  const top = allPosts.value.map((post) => ({ post, v: measure.of(post, pageOf(post)) })).filter((x): x is { post: Post; v: number } => x.v != null).sort((a, b) => b.v - a.v).slice(0, 8);
  const bar = (v: number | null, n: number, cls: string) => v != null && (
    <div class={`bar ${cls} ${n < 3 ? 'few' : ''}`} title={`${measure.label}: ${full(v)}, from ${plural(n, 'post')}`}><i style={{ width: `${(v / max) * 100}%` }} /><b>{full(v)}</b><span class="mut">{plural(n, 'post')}</span></div>
  );
  return (
    <div class="wrap">
      <Head title="What works" text="The middle result for each group. Pale bars rest on one or two posts, so treat those as hints." />
      <p class="note">{counted ? `${counted} of our posts ${counted === 1 ? 'has' : 'have'} numbers so far.` : 'None of our posts have numbers yet, so this only shows posts we saved from others.'}{solid < 2 && ' There is too little here to call a winner.'} Saved posts were picked because we liked them, so they lean toward winners.</p>
      <div class="tools">
        <Select showLabel label="Measure" value={u.measure} options={Object.entries(MEASURES).map(([k, m]) => [k, m.label])} onChange={(v) => setUi({ measure: v as MeasureKey })} />
        <Select showLabel label="Split by" value={u.splitBy} options={[['keyword', 'Comment keyword'], ['theme', 'Category'], ['angle', 'Angle'], ['format', 'Format']]} onChange={(v) => setUi({ splitBy: v as typeof u.splitBy })} />
      </div>
      <div class="two">
        <section><h3>{measure.label}</h3><span class="who"><i class="dot" />Saved from others<i class="dot ours" />Ours</span>
          {groups.length ? groups.map((g) => <div class="bars" key={g.key}><span>{g.key}</span><div>{bar(g.outside, g.outsideCount, '')}{bar(g.ours, g.oursCount, 'ours')}</div></div>) : <p class="mut">No post has the numbers for this yet.</p>}
        </section>
        <section><h3>Top posts by this measure</h3><div class="rows">{top.map(({ post, v }) => <Row key={post.id} post={post} detail={pageName(post.page)} right={full(v)} />)}{!top.length && <p class="mut">Nothing to rank yet.</p>}</div></section>
      </div>
      <Compare />
    </div>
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
        {line('Hook', (p) => p.hook || '–')}{line('Format', (p) => [p.format, p.slides && p.slides > 1 && `${p.slides} slides`].filter(Boolean).join(', ') || '–')}{line('Angle', (p) => p.angle || '–')}{line('Keyword', (p) => p.keyword || '–')}
        {STAT_KEYS.filter((k) => a.stats?.[k] != null || b.stats?.[k] != null).map((k) => line(statLabel(k), (p) => full(p.stats?.[k])))}
        {(['commentRate', 'shareRate', 'likeRate'] as const).filter((k) => [a, b].some((p) => MEASURES[k].of(p, pageOf(p)) != null)).map((k) => line(MEASURES[k].label, (p) => full(MEASURES[k].of(p, pageOf(p)))))}
        {b.works && <tr><th scope="row">What to borrow</th><td colSpan={2}>{b.works}</td></tr>}
      </tbody></table>
      {!hasStats(a) && <div><button class="primary" onClick={() => (sheet.value = { t: 'edit-post', id: a.id, draft: draftOf(a) })}>Add numbers to our post</button></div>}
    </section>
  );
}
