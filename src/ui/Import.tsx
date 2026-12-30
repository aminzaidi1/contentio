import { useState } from 'preact/hooks';
import type { Page, Post } from '../data/types';
import { byResult, findByLink, readExport, type Imported } from '../lib/csv';
import { clean, newPage, withStats } from '../lib/edit';
import { niceDate, plural, short, today } from '../lib/text';
import { allPosts, known, ourPosts, ownPageId, pages, say, sheet, store } from '../state';
import { inTurn } from './actions';
import { Segmented, Select } from './bits';
import { SheetFrame } from './Sheets';

const TOOL = 'https://github.com/andreadorizza/open-feed-sorter';
const MOST = 300;
type Choice = { row: Imported; to: string }; // `to` is 'new', 'skip', or the id of the post to update.

export function ImportSheet() {
  const [list, setList] = useState<Choice[] | null>(null), [kind, setKind] = useState<Post['kind']>('outside'), [theme, setTheme] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [total, setTotal] = useState(0);
  const own = pages.value.get(ownPageId.value);
  const sort = (rows: Imported[], k: Post['kind']): Choice[] => rows.map((row, i) => ({ row, to: findByLink(allPosts.value.filter((p) => p.kind === k), row.link)?.id ?? (k === 'outside' && i < 10 ? 'new' : 'skip') }));
  const open = async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const rows = readExport(await file.text()).sort(byResult), k = own?.handle && rows[0].page === own.handle ? 'ours' : 'outside';
      setTotal(rows.length); if (rows.length > MOST) rows.length = MOST;
      setKind(k); setList(sort(rows, k));
    } catch (e) { setError((e as Error).message); }
  };
  const chosen = list?.filter((c) => c.to !== 'skip') ?? [];
  const save = async () => {
    const s = store.value;
    if (!s) return setError('Saving is not available here.');
    if (kind !== 'ours' && chosen.some((c) => c.to === 'new' && !c.row.page)) return setError('This file has no page names, so its posts can’t be added.');
    if (new Set(chosen.filter((c) => c.to !== 'new').map((c) => c.to)).size < chosen.filter((c) => c.to !== 'new').length) return setError('Two rows point at the same post. Change one of them.');
    setBusy(true); setError('');
    const day = today();
    let saved = 0;
    try {
      if (kind !== 'ours') for (const h of new Set(chosen.filter((c) => c.to === 'new').map((c) => c.row.page))) if (!pages.value.has(h) && !(await s.get<Page>('pages', h))) await s.set('pages', h, newPage(h));
      await inTurn(chosen, async ({ row, to }) => {
        const facts = { link: row.link, postedOn: row.postedOn };
        if (to === 'new') {
          const base: Omit<Post, 'id'> = { kind, title: row.title, hook: row.title, page: kind === 'ours' ? ownPageId.value : row.page, status: kind === 'ours' ? 'Posted' : 'Saved', theme, format: row.format, addedOn: day, source: 'Imported from a file', ...facts };
          await s.set('posts', 'u-' + crypto.randomUUID().slice(0, 13), clean(withStats(base, row.stats, day)));
        } else {
          const stored = await s.get<Post>('posts', to);
          if (!stored) return;
          const { id: _id, ...old } = stored;
          // The file may not have every number, so ones it lacks stay as they were.
          const next = withStats(old, { ...old.stats, ...row.stats }, day);
          await s.set('posts', to, clean({ ...next, link: old.link || facts.link, postedOn: old.postedOn || facts.postedOn, status: old.kind === 'ours' ? 'Posted' : old.status }));
        }
        saved++;
      });
      sheet.value = null;
      say(`${plural(saved, 'post')} saved`);
    } catch { setBusy(false); setError(saved ? `${saved} of ${chosen.length} were saved before it stopped. Open the file again to finish. Posts that have a link won’t be added twice.` : 'That did not save. Check your connection and try again.'); }
  };
  const mine = ourPosts.value.filter((p) => ['Posted', 'Ready to post'].includes(p.status ?? '')).map((p) => [p.id, `Update: ${p.title}`] as [string, string]);
  const set = (i: number, to: string) => setList(list!.map((c, j) => (j === i ? { ...c, to } : c)));
  return (
    <SheetFrame top={<h3>Import posts from a file</h3>} close="Cancel">
      <div class="form">
        {!list && <>
          <p>Bring in a whole page’s posts and numbers at once, best ones first. It also works for our own page, to update many posts together.</p>
          <ol class="steps"><li>On a computer, add the free <a href={TOOL} target="_blank" rel="noopener">Open Feed Sorter</a> extension to Chrome.</li><li>Open an Instagram page, sort its posts, and export a CSV.</li><li>Choose that file here.</li></ol>
          <div><label class="button primary">Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={(e) => open(e.currentTarget.files?.[0])} /></label></div>
        </>}
        {list && <>
          <div class="field">Whose posts are these?<Segmented label="Whose posts are these?" value={kind} options={[['outside', 'Someone else’s'], ['ours', 'Ours']]} onChange={(k) => { setKind(k); setList(sort(list.map((c) => c.row), k)); }} /></div>
          <p class="mut">{kind === 'ours' ? 'For each row, pick the post it belongs to, or add it as a new one.' : 'The top 10 are ticked. Posts you already saved get their numbers updated.'}{total > MOST && ` This file has ${total} posts. Only the best ${MOST} are listed.`}</p>
          {kind !== 'ours' && <label class="field">Category for new posts<input list="import-themes" value={theme} placeholder="Optional, you can set it later" onInput={(e) => setTheme(e.currentTarget.value.trim())} /><datalist id="import-themes">{known('theme').map((x) => <option key={x} value={x} />)}</datalist></label>}
          <div class="rows">{list.map(({ row, to }, i) => {
            const facts = [row.outlier != null && `${row.outlier}x usual`, row.stats.likes != null && `${short(row.stats.likes)} likes`, row.stats.views != null && `${short(row.stats.views)} views`, row.stats.comments != null && `${short(row.stats.comments)} comments`, niceDate(row.postedOn)].filter(Boolean).join(', ');
            const text = <span><b>{row.title}</b><span class="mut">{facts}</span></span>;
            return kind === 'ours' ? <div class="match" key={i}>{text}<Select label={`What to do with ${row.title}`} value={to} options={[['skip', 'Skip this one'], ['new', 'Add as a new post'], ...mine]} onChange={(v) => set(i, v)} /></div>
              : <label class="tick" key={i}><input type="checkbox" checked={to !== 'skip'} onChange={(e) => set(i, e.currentTarget.checked ? findByLink(allPosts.value.filter((p) => p.kind === kind), row.link)?.id ?? 'new' : 'skip')} />{text}</label>;
          })}</div>
        </>}
        {error && <p class="error" role="alert">{error}</p>}
        {list && <div class="actions stick"><button class="primary" disabled={busy || !chosen.length} onClick={save}>{busy ? 'Saving…' : `Save ${plural(chosen.length, 'post')}`}</button><button onClick={() => { setList(null); setError(''); }} disabled={busy}>Choose another file</button></div>}
      </div>
    </SheetFrame>
  );
}
