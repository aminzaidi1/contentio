import { useSignal } from '@preact/signals';
import type { Post } from '../data/types';
import { addDays, dayOf, monthDays, shiftMonth, spread } from '../lib/plan';
import { niceDate, plural, today } from '../lib/text';
import { ourPosts, store } from '../state';
import { patchPosts } from '../ui/actions';
import { Icon, Row, Select } from '../ui/bits';

const order = (a: Post, b: Post) => Number(!a.postNo) - Number(!b.postNo) || (a.postNo ?? '').localeCompare(b.postNo ?? '') || a.title.localeCompare(b.title);
const markPosted = (p: Post) => patchPosts([[p.id, { status: 'Posted', postedOn: today() }]], 'Marked as posted today');

export function Calendar() {
  const now = today(), month = useSignal(now.slice(0, 7)), day = useSignal(now), start = useSignal(addDays(now, 1)), perDay = useSignal('1'), batch = useSignal('');
  const byDay = new Map<string, Post[]>();
  for (const p of ourPosts.value) { const d = dayOf(p); if (d) byDay.set(d, [...(byDay.get(d) ?? []), p]); }
  const ready = ourPosts.value.filter((p) => p.status === 'Ready to post'), loose = ready.filter((p) => !p.plannedOn).sort(order);
  const late = ourPosts.value.filter((p) => p.status !== 'Posted' && p.plannedOn && p.plannedOn < now).sort(order);
  const picked = (byDay.get(day.value) ?? []).sort(order), canSave = !!store.value;
  const batches = [...new Set(loose.map((p) => p.batch).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const some = batches.includes(batch.value) ? loose.filter((p) => p.batch === batch.value) : loose;
  const fill = () => {
    const from = start.value < now ? now : start.value;
    const plan = spread(some, ourPosts.value.filter((p) => p.status !== 'Posted'), from, Number(perDay.value));
    void patchPosts([...plan].map(([id, plannedOn]) => [id, { plannedOn }]), `${plural(plan.size, 'post')} planned`);
    month.value = from.slice(0, 7); day.value = from;
  };
  const item = (p: Post) => (
    <div class="planned" key={p.id}><Row post={p} detail={p.status === 'Posted' ? 'Posted' : [p.format, p.keyword && `Keyword ${p.keyword}`].filter(Boolean).join(', ')} />
      {p.status !== 'Posted' && <div><input type="date" aria-label={`Day for ${p.title}`} value={p.plannedOn ?? ''} onChange={(e) => patchPosts([[p.id, { plannedOn: e.currentTarget.value }]], e.currentTarget.value ? `Moved to ${niceDate(e.currentTarget.value)}` : 'Taken off the calendar')} /><button onClick={() => markPosted(p)}>Mark as posted</button></div>}</div>
  );
  return (
    <>
      {late.length > 0 && <section class="group"><h3>Planned days that have passed <span class="mut">{late.length}</span></h3>{late.map(item)}</section>}
      <section class="cal">
        <header><button class="icon" aria-label="Month before" onClick={() => (month.value = shiftMonth(month.value, -1))}><Icon name="back" /></button>
          <h3>{new Date(month.value + '-15T12:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h3>
          <button class="icon" aria-label="Month after" onClick={() => (month.value = shiftMonth(month.value, 1))}><Icon name="open" /></button></header>
        <div class="weekdays" aria-hidden="true">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div class="days">{monthDays(month.value).map((d) => {
          const list = byDay.get(d) ?? [];
          return (
            <button key={d} class={[d.slice(0, 7) !== month.value && 'other', d === now && 'now'].filter(Boolean).join(' ')} aria-pressed={d === day.value} aria-label={`${niceDate(d)}, ${plural(list.length, 'post')}`} onClick={() => (day.value = d)}>
              <span>{Number(d.slice(8))}</span>
              <span class="marks">{list.slice(0, 3).map((p) => <i key={p.id} class={p.status === 'Posted' ? 'dot' : 'dot ours'} />)}{list.length > 3 && <small>+{list.length - 3}</small>}</span>
              <span class="names">{list.slice(0, 2).map((p) => <span key={p.id}>{p.title}</span>)}</span>
            </button>
          );
        })}</div>
        <span class="who"><i class="dot ours" />Planned<i class="dot" />Posted</span>
      </section>
      <section class="group">
        <h3>{niceDate(day.value)}</h3>
        {picked.map(item)}
        {!picked.length && <p class="mut">Nothing on this day.</p>}
        {loose.length > 0 && canSave && day.value >= now && <Select label="Add a ready post to this day" value="" options={[['', 'Add a ready post to this day'], ...loose.map((p) => [p.id, [p.postNo, p.title].filter(Boolean).join(' ')] as [string, string])]} onChange={(id) => { if (id) void patchPosts([[id, { plannedOn: day.value }]], 'Added to the calendar'); }} />}
      </section>
      {loose.length > 0 && (
        <section class="note plan"><h3>{plural(loose.length, 'ready post')} without a day</h3><p class="mut">Plan them in number order. Days that are already full are skipped.</p>
          <div class="tools">{batches.length > 1 && <Select showLabel label="Which posts" value={batch.value} options={[['', 'All of them'], ...batches.map((x) => [x, x] as [string, string])]} onChange={(v) => (batch.value = v)} />}<label class="field">Start on<input type="date" min={now} value={start.value} onChange={(e) => (start.value = e.currentTarget.value || now)} /></label>
            <Select showLabel label="Posts a day" value={perDay.value} options={[['1', '1'], ['2', '2'], ['3', '3']]} onChange={(v) => (perDay.value = v)} /></div>
          <div><button class="primary" onClick={fill}>Plan {plural(some.length, 'post')}</button></div></section>
      )}
    </>
  );
}
