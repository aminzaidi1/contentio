import { useSignal } from '@preact/signals';
import { SKIPPED, STAGES, type Post } from '../data/types';
import { hasStats } from '../lib/stats';
import { plural, short, today } from '../lib/text';
import { numbersDue } from '../lib/plan';
import { allPosts, dueForNumbers, isSkipped, ourPosts, pageName, say, setUi, sheet, ui } from '../state';
import { Dot, Head, Row, Segmented, Select } from '../ui/bits';
import { draftOf } from '../ui/draft';
import { Calendar } from './Calendar';

export function OurPosts() {
  const u = ui.value;
  return (
    <div class="wrap">
      <Head title="Our posts" text={u.ours === 'hooks' ? 'Every hook we have written or saved, ready to copy and rework.' : u.ours === 'calendar' ? 'What goes out when. Tap a day to see it or add to it.' : 'Every post from idea to posted. Add numbers once a post has been up for about a week.'}>
        <Segmented label="Show" value={u.ours} options={[['pipeline', 'Pipeline'], ['calendar', 'Calendar'], ['hooks', 'Hooks']]} onChange={(v) => setUi({ ours: v })} />
      </Head>
      {u.ours === 'hooks' ? <Hooks /> : u.ours === 'calendar' ? <Calendar /> : <Pipeline />}
    </div>
  );
}

const anchor = (s: string) => 'stage-' + s.replace(/ /g, '-');
function Pipeline() {
  const query = useSignal(''), open = useSignal<string[]>([]), q = query.value.toLowerCase();
  const list = ourPosts.value.filter((p) => !q || [p.title, p.hook, p.theme, p.keyword, p.batch].join(' ').toLowerCase().includes(q));
  const newest = (a: Post, b: Post) => (b.postNo ?? '').localeCompare(a.postNo ?? '') || (b.batch ?? '').localeCompare(a.batch ?? '');
  const due = dueForNumbers.value, quick = (p: Post) => (sheet.value = { t: 'edit-post', id: p.id, draft: { ...draftOf(p), quick: true } });
  return (
    <>
      {due.length > 0 && !q && <section class="note due"><div><h3>{plural(due.length, 'post')} waiting for numbers</h3><p class="mut">{due[0].title}{numbersDue(due[0], today()) !== 'No numbers yet' && `: ${numbersDue(due[0], today())!.toLowerCase()}`}{due.length > 1 && `, and ${due.length - 1} more`}</p></div><button class="primary" onClick={() => quick(due[0])}>Add numbers</button></section>}
      <div class="flow">{STAGES.map((s) => <button key={s} onClick={() => document.getElementById(anchor(s))?.scrollIntoView({ block: 'start' })}><b>{ourPosts.value.filter((p) => p.status === s).length}</b>{s}</button>)}</div>
      <div class="tools"><input type="search" placeholder="Search our posts" aria-label="Search our posts" value={query.value} onInput={(e) => (query.value = e.currentTarget.value)} /><button onClick={() => (sheet.value = { t: 'edit-backup' })}>Back up or restore</button></div>
      {[...STAGES, ...SKIPPED].map((s) => {
        const rows = list.filter((p) => p.status === s).sort(newest);
        if (!rows.length) return null;
        const cap = q || open.value.includes(s) ? rows.length : (SKIPPED as readonly string[]).includes(s) ? 0 : 8;
        return (
          <section class="group" id={anchor(s)} key={s}>
            <h3>{s} <span class="mut">{rows.length}</span></h3>
            <div class="rows">{rows.slice(0, cap).map((p) => <Row key={p.id} post={p} detail={p.hook && p.hook !== p.title ? p.hook : p.theme} right={hasStats(p) ? short(p.stats!.likes) + ' likes' : s === 'Posted' ? 'Needs numbers' : p.batch} />)}</div>
            {rows.length > cap && <button class="link" onClick={() => (open.value = [...open.value, s])}>Show {cap ? 'all ' : ''}{rows.length} {s.toLowerCase()}</button>}
          </section>
        );
      })}
      {!list.length && <p class="note">{q ? 'No posts match.' : 'No posts of ours yet. Add one, or start an idea from a saved post.'}</p>}
    </>
  );
}

function Hooks() {
  const query = useSignal(''), all = useSignal(false), copied = useSignal(''), q = query.value.toLowerCase(), from = ui.value.hooksFrom;
  const list = allPosts.value
    .filter((p) => p.hook && (from === 'all' || (from === 'outside' ? p.kind !== 'ours' : p.kind === 'ours' && (from === 'skipped') === isSkipped(p))) && (!q || [p.hook, p.theme, p.angle, p.title].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (b.stats?.likes ?? 0) - (a.stats?.likes ?? 0) || (b.postNo ?? '').localeCompare(a.postNo ?? ''));
  const copy = async (p: Post) => {
    try { await navigator.clipboard.writeText(p.hook!); copied.value = p.id; setTimeout(() => (copied.value = ''), 1500); } catch { say('Copying is blocked here. Press and hold the text instead.'); }
  };
  const cap = all.value || q ? list.length : 40;
  return (
    <>
      <div class="tools">
        <input type="search" placeholder="Search hooks" aria-label="Search hooks" value={query.value} onInput={(e) => (query.value = e.currentTarget.value)} />
        <Select label="Whose hooks" value={from} options={[['all', 'All hooks'], ['ours', 'Ours, used or in progress'], ['skipped', 'Ours, skipped'], ['outside', 'Saved from others']]} onChange={(v) => setUi({ hooksFrom: v })} />
      </div>
      <div class="rows">
        {list.slice(0, cap).map((p) => (
          <div class="hook" key={p.id}><div><p>{p.hook}</p><span class="who"><Dot post={p} />{[p.kind === 'ours' ? p.status : pageName(p.page), p.angle, p.stats?.likes != null && short(p.stats.likes) + ' likes'].filter(Boolean).join(', ')}</span></div>
            <button onClick={() => copy(p)}>{copied.value === p.id ? 'Copied' : 'Copy'}</button></div>
        ))}
      </div>
      {list.length > cap && <button class="link" onClick={() => (all.value = true)}>Show all {list.length} hooks</button>}
      {!list.length && <p class="note">No hooks match.</p>}
    </>
  );
}
