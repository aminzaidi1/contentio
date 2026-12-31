import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { STAT_KEYS, type Collection, type Page, type Post } from '../data/types';
import { statLabel } from '../lib/edit';
import { hasStats, median, MEASURES } from '../lib/stats';
import { full, niceDate, safeLink, short } from '../lib/text';
import { allPosts, isSkipped, ledTo, pageName, pages, posts, say, sayFailed, setUi, sheet, store } from '../state';
import { Cover, Dot, Row } from './bits';
import { draftOf } from './draft';
import { EditPage, EditPost } from './Forms';
import { ImportSheet } from './Import';
import { BackupSheet } from './Backup';

export function Sheets() {
  const s = sheet.value, dialog = useRef<HTMLDialogElement>(null);
  const editing = s?.t.startsWith('edit') ?? false;
  useEffect(() => {
    const d = dialog.current!;
    if (s && !d.open) d.showModal();
    if (!s && d.open) d.close();
    d.scrollTop = 0;
  }, [s?.t, s && 'id' in s ? s.id : '']);
  return (
    <dialog ref={dialog} aria-label="Details" onClose={() => (sheet.value = null)} onClick={(e) => { if (e.target === dialog.current && !editing) sheet.value = null; }}>
      {s?.t === 'post' && posts.value.get(s.id) && <PostSheet key={s.id} post={posts.value.get(s.id)!} />}
      {s?.t === 'page' && pages.value.get(s.id) && <PageSheet key={s.id} page={pages.value.get(s.id)!} />}
      {s?.t === 'edit-post' && <EditPost key={s.id ?? 'new'} id={s.id} draft={s.draft} />}
      {s?.t === 'edit-import' && <ImportSheet />}
      {s?.t === 'edit-backup' && <BackupSheet />}
      {s?.t === 'edit-page' && <EditPage key={s.id ?? 'new'} id={s.id} fields={s.fields} />}
    </dialog>
  );
}
export const SheetFrame = ({ top, close = 'Close', children }: { top: ComponentChildren; close?: string; children: ComponentChildren }) => (
  <div class="sheet"><header>{top}<button class="quiet" onClick={() => (sheet.value = null)}>{close}</button></header>{children}</div>
);
const Stat = ({ value, label }: { value: string; label: string }) => <div><b>{value}</b><span class="mut">{label}</span></div>;

function PostSheet({ post: p }: { post: Post }) {
  const ours = p.kind === 'ours', from = (p.inspiredBy ?? []).map((i) => posts.value.get(i)).filter((x): x is Post => !!x), led = ledTo(p.id);
  const page = pages.value.get(p.page ?? '');
  const facts = [p.theme, [p.format, p.slides && p.slides > 1 && `${p.slides} slides`].filter(Boolean).join(', '), p.angle, p.design, p.keyword && `Keyword ${p.keyword}`, ours && p.batch, ours && p.postNo && `Post ${p.postNo}`, ours && p.status !== 'Posted' && p.plannedOn && `Planned for ${niceDate(p.plannedOn)}`, p.postedOn && `Posted ${niceDate(p.postedOn)}`].filter(Boolean);
  const rates = (['commentRate', 'shareRate', 'likeRate'] as const).map((k) => [MEASURES[k].label.toLowerCase(), MEASURES[k].of(p, page)] as const).filter(([, v]) => v != null).map(([l, v]) => `${full(v)} ${l}`);
  return (
    <SheetFrame top={<span class="who"><Dot post={p} />{ours ? `Ours, ${(p.status ?? '').toLowerCase()}` : <button class="link" onClick={() => p.page && page && (sheet.value = { t: 'page', id: p.page })}>{pageName(p.page)}</button>}</span>}>
      <div class="hero"><Cover post={p} /><div><h2>{p.title}</h2>{p.hook && p.hook !== p.title && <p>{p.hook}</p>}<ul class="facts">{facts.map((f) => <li key={String(f)}>{f}</li>)}</ul>{safeLink(p.link) && <a href={p.link} target="_blank" rel="noopener">Open on Instagram</a>}</div></div>
      {hasStats(p) ? (
        <section><div class="stats">{STAT_KEYS.filter((k) => p.stats![k] != null).map((k) => <Stat key={k} value={short(p.stats![k])} label={statLabel(k)} />)}</div>
          <p class="mut">{[rates.join(', '), p.statsOn && `Numbers from ${niceDate(p.statsOn)}`].filter(Boolean).join('. ')}</p>
          {!!p.history?.length && <p class="mut">Earlier: {p.history.slice(-4).map((h) => `${niceDate(h.on) || 'undated'}, ${short(h.likes)} likes`).join('; ')}</p>}</section>
      ) : <p class="note">No numbers yet.</p>}
      {p.works && <section><h3>What to borrow</h3><p>{p.works}</p></section>}
      {p.avoid && <section><h3>What to skip</h3><p>{p.avoid}</p></section>}
      {p.notes && <section><h3>Notes</h3><p>{p.notes}</p></section>}
      {from.length > 0 && <section><h3>Inspired by</h3><div class="rows">{from.map((x) => <Row key={x.id} post={x} detail={pageName(x.page)} right={x.stats?.likes != null ? short(x.stats.likes) + ' likes' : ''} />)}</div></section>}
      {led.length > 0 && <section><h3>Led to our posts</h3><div class="rows">{led.map((x) => <Row key={x.id} post={x} detail={x.angle} right={x.status} />)}</div></section>}
      <div class="actions">
        <button class="primary" onClick={() => (sheet.value = { t: 'edit-post', id: p.id, draft: draftOf(p) })}>{hasStats(p) ? 'Edit or update numbers' : 'Add numbers or edit'}</button>
        {ours ? <button onClick={() => { sheet.value = null; setUi({ tab: 'works', works: 'results', compareOurs: p.id, compareOutside: '' }); setTimeout(() => document.getElementById('compare')?.scrollIntoView(), 50); }}>Compare</button>
          : <button onClick={() => (sheet.value = { t: 'edit-post', draft: draftOf({ kind: 'ours', theme: p.theme, angle: p.angle, format: p.format, inspiredBy: [p.id] }) })}>Start an idea from this</button>}
      </div>
    </SheetFrame>
  );
}

function PageSheet({ page: g }: { page: Page }) {
  const mine = g.kind === 'ours';
  const list = allPosts.value.filter((p) => p.page === g.id && !isSkipped(p)).sort((a, b) => (b.stats?.likes ?? 0) - (a.stats?.likes ?? 0) || (b.postNo ?? '').localeCompare(a.postNo ?? ''));
  const rate = median(list.map((p) => MEASURES.commentRate.of(p)));
  return (
    <SheetFrame top={<span class="who"><i class={mine ? 'dot ours' : 'dot'} />{mine ? 'Our page' : 'Page'}</span>}>
      <div><h2>{g.name}</h2>{g.notes && <p>{g.notes}</p>}</div>
      <section><div class="stats">{!!g.followers && <Stat value={short(g.followers)} label="Followers" />}{!!g.postsCount && <Stat value={full(g.postsCount)} label="Posts on page" />}<Stat value={String(list.length)} label="Saved here" />{rate != null && <Stat value={full(rate)} label="Comments per 100 likes" />}</div>
        {g.checkedOn && <p class="mut">Page numbers from {niceDate(g.checkedOn)}</p>}</section>
      <div class="actions">
        {!mine && <button class="primary" onClick={() => (sheet.value = { t: 'edit-post', draft: draftOf({ kind: 'outside', page: g.id }) })}>Add a post from this page</button>}
        <button onClick={() => (sheet.value = { t: 'edit-page', id: g.id, fields: { handle: g.handle ?? '', followers: g.followers?.toString() ?? '', postsCount: g.postsCount?.toString() ?? '', link: g.link ?? '', notes: g.notes ?? '' } })}>Edit page</button>
        {safeLink(g.link) && <a href={g.link} target="_blank" rel="noopener">Open on Instagram</a>}
      </div>
      <div class="rows">{list.map((p) => <Row key={p.id} post={p} detail={p.angle} right={p.stats?.likes != null ? short(p.stats.likes) + ' likes' : p.status} />)}</div>
    </SheetFrame>
  );
}

/** Asks for a second tap, then deletes with a way back. */
export function DeleteButton({ from, id, what }: { from: Collection; id: string; what: string }) {
  const [armed, arm] = useState(false);
  const go = async () => {
    if (!armed) { arm(true); setTimeout(() => arm(false), 4000); return; }
    const s = store.value!;
    try {
      const old = await s.get<object>(from, id);
      await s.remove(from, id);
      sheet.value = null;
      say(`${what} deleted`, old ? () => void s.set(from, id, old).catch(sayFailed) : undefined);
    } catch (e) { sayFailed(e); }
  };
  return <button type="button" class="danger" onClick={go}>{armed ? 'Tap again to delete' : 'Delete'}</button>;
}
