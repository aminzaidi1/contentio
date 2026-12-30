import type { InputHTMLAttributes, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { FORMATS, SKIPPED, STAGES, STAT_KEYS, type Page, type Post } from '../data/types';
import { applyPage, applyPost, FieldError, newPage, statLabel } from '../lib/edit';
import { shrink } from '../lib/image';
import { parseHandle, today } from '../lib/text';
import { allPosts, known, outsidePosts, ownPageId, pages, posts, say, sayFailed, sheet, store, type PostDraft } from '../state';
import { Cover, Icon, Segmented, Select } from './bits';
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
    if (shot && s!.upload) { draft.image = await s!.upload(shot.blob); setShot(null); }
    const key = id ?? 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const old = id ? strip(await s!.get<Post>('posts', id)) : null;
    const next = applyPost(old, draft.kind, f, draft.inspiredBy, draft.image, ownPageId.value, today());
    if (!ours && !pages.value.has(next.page!) && !(await s!.get('pages', next.page!))) await s!.set('pages', next.page!, newPage(next.page!));
    await s!.set('posts', key, next);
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
      const v = await s!.readScreenshot!(shot!.blob, { themes: known('theme'), angles: known('angle') });
      let n = 0;
      const put = (k: string, x: unknown) => { if (!f[k] && ((typeof x === 'string' && x) || (typeof x === 'number' && Number.isFinite(x)))) { f[k] = String(x); n++; } };
      put('page', v.page); put('title', v.title); put('format', (FORMATS as readonly string[]).includes(v.format ?? '') ? v.format : null); put('keyword', v.keyword); put('theme', v.category); put('angle', v.angle);
      for (const k of STAT_KEYS) put(k, typeof v[k] === 'number' ? v[k] : null);
      if (ours) put('hook', v.title);
      setHint(n ? 'Filled in. Check the numbers before you save.' : 'Nothing new to fill in. Fields that already had something were left alone.');
    } catch (e) { setHint((e as { code?: string })?.code === 'rate_limited' ? 'Too many requests just now. Try again in a minute, or type the numbers in.' : 'Could not read this one. Type the numbers in instead.'); }
    setReading(false);
  };
  const options = (list: readonly string[]) => list.map((x) => [x, x] as [string, string]);
  return (
    <SheetFrame top={<h3>{id ? 'Edit post' : 'Add a post'}</h3>} close="Cancel">
      <div class="form" ref={box}>
        {!id && <div class="field">Whose post is it?<Segmented label="Whose post is it?" value={draft.kind} options={[['outside', 'Someone else’s'], ['ours', 'Ours']]} onChange={(v) => { draft.kind = v; redraw(); }} /></div>}
        <div class="shot">
          {shot ? <img class="cover" src={shot.url} alt="Chosen screenshot" /> : <Cover post={{ image: draft.image, title: 'No image yet', kind: draft.kind }} />}
          <div>
            <label class={s?.upload ? 'button' : 'button off'}>{shot || draft.image ? 'Change image' : 'Choose a screenshot'}<input type="file" accept="image/*" disabled={!s?.upload} onChange={(e) => choose(e.currentTarget.files?.[0])} /></label>
            {shot && s?.readScreenshot && <button type="button" disabled={reading} onClick={read}>Fill in from screenshot</button>}
            <span class="mut" role="status">{hint || (s?.upload ? 'A screenshot with the numbers showing works best.' : 'Images can’t be saved here.')}</span>
          </div>
        </div>
        <div class="cols">
          {input('title', 'Title or hook')}
          {ours ? input('hook', 'Hook on the post') : input('page', 'Page', { list: 'known-pages', autocapitalize: 'none', autocorrect: 'off', placeholder: '@name' })}
          {input('link', 'Link', { type: 'url', placeholder: 'https://' })}
          {ours && <Select showLabel label="Stage" value={f.status} options={options([...STAGES, ...SKIPPED])} onChange={(v) => { f.status = v; redraw(); }} />}
        </div>
        <fieldset><legend>Numbers</legend><p class="mut">Leave blank what you can’t see. 12K works too.</p><div class="cols small">{STAT_KEYS.map((k) => input(k, statLabel(k), { key: k }))}</div></fieldset>
        <div class="cols">
          {input('theme', 'Category', { list: 'known-themes', placeholder: 'Pick one or type a new one' })}
          {input('angle', 'Angle', { list: 'known-angles', placeholder: 'Such as Tier list' })}
          <Select showLabel label="Format" value={f.format} options={[['', 'Not set'], ...options(FORMATS)]} onChange={(v) => { f.format = v; redraw(); }} />
          {input('keyword', 'Comment keyword')}
          {input('postedOn', 'Posted on', { type: 'date' })}
        </div>
        {!ours && area('works', 'What to borrow from it')}
        {area('notes', 'Notes', 2)}
        {ours && <div class="field">Inspired by
          {draft.inspiredBy.length > 0 && <div class="chips">{draft.inspiredBy.map((i) => posts.value.get(i)).filter((x): x is Post => !!x).map((x) => <button type="button" key={x.id} aria-label={`Remove ${x.title}`} onClick={() => { draft.inspiredBy = draft.inspiredBy.filter((y) => y !== x.id); redraw(); }}><span>{x.title}</span><Icon name="close" /></button>)}</div>}
          <Select label="Link a saved post" value="" options={[['', 'Link a saved post'], ...outsidePosts.value.filter((x) => !draft.inspiredBy.includes(x.id)).sort((a, b) => a.title.localeCompare(b.title)).map((x) => [x.id, x.title] as [string, string])]} onChange={(v) => { if (v) { draft.inspiredBy = [...draft.inspiredBy, v]; redraw(); } }} />
        </div>}
        <datalist id="known-pages">{[...pages.value.values()].filter((g) => g.kind !== 'ours' && g.handle).map((g) => <option key={g.id} value={g.handle} />)}</datalist>
        <datalist id="known-themes">{known('theme').map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="known-angles">{known('angle').map((x) => <option key={x} value={x} />)}</datalist>
        {foot(id ? <DeleteButton from="posts" id={id} what="Post" /> : false)}
      </div>
    </SheetFrame>
  );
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
