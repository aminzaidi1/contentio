import type { InputHTMLAttributes, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { FORMATS, SKIPPED, STAGES, STAT_KEYS, type Page, type Post } from '../data/types';
import { applyPage, applyPost, FieldError, newPage, statLabel } from '../lib/edit';
import { shrink } from '../lib/image';
import { parseHandle, today } from '../lib/text';
import { allPosts, designNames, dueForNumbers, known, outsidePosts, ownPageId, pages, posts, say, sayFailed, sheet, store, type PostDraft } from '../state';
import { Cover, Icon, Segmented, Select } from './bits';
import { draftOf } from './draft';
import { DeleteButton, SheetFrame } from './Sheets';

type Fields = Record<string, string>;
const strip = <T extends object>(o: T | null) => { if (!o) return null; const { id: _id, ...rest } = o as T & { id?: string }; return rest as Omit<T, 'id'>; };

function useForm(initial: Fields, save: () => Promise<void>) {
  const box = useRef<HTMLDivElement>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    if (!store.value) return setError('Saving is not available here. Open the page while signed in to Claude.');
    setError(''); setBusy(true);
    try { await save(); } catch (e) {
      if (e instanceof FieldError) { setError(e.message); box.current?.querySelector<HTMLElement>(`[name="${e.field}"]`)?.focus(); } else sayFailed(e);
    } finally { setBusy(false); }
  };
  const input = (name: string, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label class="field">{label}<input name={name} autocomplete="off" {...props} value={initial[name] ?? ''}
      onInput={(e) => { initial[name] = e.currentTarget.value; }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }} /></label>
  );
  const area = (name: string, label: string, rows = 3) => <label class="field">{label}<textarea name={name} rows={rows} value={initial[name] ?? ''} onInput={(e) => { initial[name] = e.currentTarget.value; }} /></label>;
  const foot = (extra: JSX.Element | false | undefined) => <>{error && <p class="error" role="alert">{error}</p>}<div class="actions"><button type="button" class="primary" disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Save'}</button>{extra}</div></>;
  return { box, input, area, foot };
}

export function EditPost({ id, draft }: { id?: string; draft: PostDraft }) {
  // The draft lives in the sheet signal, so what was typed survives a reload of the page.
  const f = draft.fields, [, again] = useState(0), redraw = () => again((n) => n + 1);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null), [hint, setHint] = useState(''), [reading, setReading] = useState(false);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  const s = store.value, ours = draft.kind === 'ours';

  const { box, input, area, foot } = useForm(f, async () => {
    applyPost(null, draft.kind, f, draft.inspiredBy, undefined, ownPageId.value, today()); // Check the fields before uploading anything.
    if (shot && s!.upload && !draft.quick) { draft.image = await s!.upload(shot.blob); setShot(null); }
    const key = id ?? 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const old = id ? strip(await s!.get<Post>('posts', id)) : null;
    const next = applyPost(old, draft.kind, f, draft.inspiredBy, draft.image, ownPageId.value, today());
    if (!ours && !pages.value.has(next.page!) && !(await s!.get('pages', next.page!))) await s!.set('pages', next.page!, newPage(next.page!));
    await s!.set('posts', key, next);
    if (draft.quick) {
      const more = dueForNumbers.value.filter((p) => p.id !== id);
      sheet.value = more[0] ? { t: 'edit-post', id: more[0].id, draft: { ...draftOf(more[0]), quick: true } } : null;
      return say(more[0] ? `Saved. ${more.length} to go` : 'Saved. All numbers are in');
    }
    sheet.value = null;
    say(id ? 'Saved' : ours ? 'Added to our posts' : 'Added to inspiration');
  });
  const choose = async (file?: File) => {
    if (!file) return;
    try { const blob = await shrink(file); setShot({ blob, url: URL.createObjectURL(blob) }); setHint(s?.readScreenshot ? '' : 'Now type in the numbers you can see.'); } catch { setHint('That image could not be opened. Try a screenshot instead.'); }
  };
  const read = async () => {
    setReading(true); setHint('Reading the screenshot…');
    try {
      const v = await s!.readScreenshot!(shot!.blob, { themes: known('theme'), angles: known('angle'), designs: designNames() });
      let n = 0;
      if (draft.quick) for (const k of STAT_KEYS) if (typeof v[k] === 'number') f[k] = ''; // Fresh numbers replace the old ones.
      const put = (k: string, x: unknown) => { if (!f[k] && ((typeof x === 'string' && x) || (typeof x === 'number' && Number.isFinite(x)))) { f[k] = String(x); n++; } };
      if (!draft.quick) { put('page', v.page); put('title', v.title); put('format', (FORMATS as readonly string[]).includes(v.format ?? '') ? v.format : null); put('keyword', v.keyword); put('theme', v.category); put('angle', v.angle); put('design', v.design); if (ours) put('hook', v.title); }
      for (const k of STAT_KEYS) put(k, typeof v[k] === 'number' ? v[k] : null);
      setHint(n ? 'Filled in. Check the numbers before you save.' : 'Nothing new to fill in. Fields that already had something were left alone.');
    } catch (e) { setHint((e as { code?: string })?.code === 'rate_limited' ? 'Too many requests just now. Try again in a minute, or type the numbers in.' : 'Could not read this one. Type the numbers in instead.'); }
    setReading(false);
  };
  const options = (list: readonly string[]) => list.map((x) => [x, x] as [string, string]);
  const picture = (
        <div class="shot">
          {shot ? <img class="cover" src={shot.url} alt="Chosen screenshot" /> : <Cover post={{ image: draft.image, title: 'No image yet', kind: draft.kind }} />}
          <div>
            <label class={s?.upload ? 'button' : 'button off'}>{draft.quick ? 'Choose a screenshot' : shot || draft.image ? 'Change image' : 'Choose a screenshot'}<input type="file" accept="image/*" disabled={!s?.upload} onChange={(e) => choose(e.currentTarget.files?.[0])} /></label>
            {shot && s?.readScreenshot && <button type="button" disabled={reading} onClick={read}>Fill in from screenshot</button>}
            <span class="mut" role="status">{hint || (draft.quick ? 'A screenshot of its insights can fill these in.' : s?.upload ? 'A screenshot with the numbers showing works best.' : 'Images can’t be saved here.')}</span>
          </div>
        </div>
  );
  const numbers = <fieldset><legend>Numbers</legend><p class="mut">Leave blank what you can’t see. 12K works too.</p><div class="cols small">{STAT_KEYS.map((k) => input(k, statLabel(k), { key: k }))}</div></fieldset>;
  if (draft.quick) return (
    <SheetFrame top={<h3>Add numbers</h3>} close="Later">
      <div class="form" ref={box}><h2>{f.title}</h2>{s?.readScreenshot && picture}{numbers}<div class="cols">{input('postedOn', 'Posted on', { type: 'date' })}</div>{foot(false)}</div>
    </SheetFrame>
  );
  return (
    <SheetFrame top={<h3>{id ? 'Edit post' : 'Add a post'}</h3>} close="Cancel">
      <div class="form" ref={box}>
        {!id && <div class="field">Whose post is it?<Segmented label="Whose post is it?" value={draft.kind} options={[['outside', 'Someone else’s'], ['ours', 'Ours']]} onChange={(v) => { draft.kind = v; redraw(); }} /></div>}
        {picture}
        <div class="cols">
          {input('title', 'Title or hook')}
          {ours ? <div class="field">{input('hook', 'Hook on the post')}{s?.suggestHooks && <Hooks fields={f} pick={(h) => { f.hook = h; redraw(); }} />}</div> : input('page', 'Page', { list: 'known-pages', autocapitalize: 'none', autocorrect: 'off', placeholder: '@name' })}
          {input('link', 'Link', { type: 'url', placeholder: 'https://' })}
          {ours && <Select showLabel label="Stage" value={f.status} options={options([...STAGES, ...SKIPPED])} onChange={(v) => { f.status = v; redraw(); }} />}
        </div>
        {numbers}
        <div class="cols">
          {input('theme', 'Category', { list: 'known-themes', placeholder: 'Pick one or type a new one' })}
          {input('angle', 'Angle', { list: 'known-angles', placeholder: 'Such as Tier list' })}
          {input('design', 'Design style', { list: 'known-designs', placeholder: 'Such as Editorial' })}
          <Select showLabel label="Format" value={f.format} options={[['', 'Not set'], ...options(FORMATS)]} onChange={(v) => { f.format = v; redraw(); }} />
          {input('keyword', 'Comment keyword')}
          {ours && f.status !== 'Posted' ? input('plannedOn', 'Planned for', { type: 'date' }) : input('postedOn', 'Posted on', { type: 'date' })}
        </div>
        {!ours && area('works', 'What to borrow from it')}
        {area('notes', 'Notes', 2)}
        {ours && <div class="field">Inspired by
          {draft.inspiredBy.length > 0 && <div class="chips">{draft.inspiredBy.map((i) => posts.value.get(i)).filter((x): x is Post => !!x).map((x) => <button type="button" key={x.id} aria-label={`Remove ${x.title}`} onClick={() => { draft.inspiredBy = draft.inspiredBy.filter((y) => y !== x.id); redraw(); }}><span>{x.title}</span><Icon name="close" /></button>)}</div>}
          <Select label="Link a saved post" value="" options={[['', 'Link a saved post'], ...outsidePosts.value.filter((x) => !draft.inspiredBy.includes(x.id)).sort((a, b) => a.title.localeCompare(b.title)).map((x) => [x.id, x.title] as [string, string])]} onChange={(v) => { if (v) { draft.inspiredBy = [...draft.inspiredBy, v]; redraw(); } }} />
        </div>}
        <datalist id="known-pages">{[...pages.value.values()].filter((g) => g.kind !== 'ours' && g.handle).map((g) => <option key={g.id} value={g.handle} />)}</datalist>
        <datalist id="known-themes">{known('theme').map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="known-designs">{designNames().map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="known-angles">{known('angle').map((x) => <option key={x} value={x} />)}</datalist>
        {foot(id ? <DeleteButton from="posts" id={id} what="Post" /> : false)}
      </div>
    </SheetFrame>
  );
}

function Hooks({ fields: f, pick }: { fields: Fields; pick(hook: string): void }) {
  const [list, setList] = useState<string[]>([]), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const write = async () => {
    if (!f.title?.trim() && !f.notes?.trim()) return setNote('Add a title first, so there is something to go on.');
    setBusy(true); setNote('Writing hooks…');
    const liked = (a: Post, b: Post) => (b.stats?.likes ?? 0) - (a.stats?.likes ?? 0);
    try {
      const hooks = await store.value!.suggestHooks!({
        title: f.title, theme: f.theme, angle: f.angle, notes: f.notes,
        winners: [...outsidePosts.value].sort(liked).slice(0, 20).map((p) => p.hook || p.title),
        ours: allPosts.value.filter((p) => p.kind === 'ours' && p.hook).map((p) => p.hook!).slice(0, 80),
      });
      setList(hooks); setNote(hooks.length ? 'Tap one to use it.' : 'Nothing usable came back. Try again.');
    } catch (e) { setNote((e as { code?: string })?.code === 'rate_limited' ? 'Too many requests just now. Try again in a minute.' : 'That did not work. Try again.'); }
    setBusy(false);
  };
  return <div class="hooks"><button type="button" disabled={busy} onClick={write}>{list.length ? 'Suggest more hooks' : 'Suggest hooks'}</button>{note && <span class="mut" role="status">{note}</span>}
    {list.map((h) => <button type="button" class="option" key={h} aria-pressed={f.hook === h} onClick={() => pick(h)}>{h}</button>)}</div>;
}

export function EditPage({ id, fields: f }: { id?: string; fields: Fields }) {
  const page = id ? pages.value.get(id) : undefined, own = page?.kind === 'ours';
  const { box, input, area, foot } = useForm(f, async () => {
    const s = store.value!, key = id ?? parseHandle(f.handle ?? '');
    if (!id && pages.value.has(key)) throw new FieldError('That page is already here.', 'handle');
    const old = id ? strip(await s.get<Page>('pages', id)) : null, next = applyPage(old, f, today());
    await s.set('pages', key, next);
    sheet.value = null;
    say('Page saved');
  });
  return (
    <SheetFrame top={<h3>{id ? 'Edit page' : 'Add a page'}</h3>} close="Cancel">
      <div class="form" ref={box}>
        <div class="cols">
          {input('handle', 'Instagram name', { readOnly: !!id && !own, autocapitalize: 'none', autocorrect: 'off', placeholder: '@name' })}
          {input('followers', 'Followers')}{input('postsCount', 'Posts on the page')}{input('link', 'Link', { type: 'url', placeholder: 'https://' })}
        </div>
        {area('notes', 'Why we follow it')}
        {foot(!!id && !own && !allPosts.value.some((p) => p.page === id) && <DeleteButton from="pages" id={id} what="Page" />)}
      </div>
    </SheetFrame>
  );
}
