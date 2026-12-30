import { useState } from 'preact/hooks';
import type { Post } from '../data/types';
import { makeBackup, planRestore, readBackup, toBlob, toDataUrl, type Backup, type RestoreMode } from '../lib/backup';
import { writeCsv } from '../lib/csv';
import { plural, today } from '../lib/text';
import { allPosts, ourPosts, outsidePosts, pages, posts, say, sayFailed, sheet, store } from '../state';
import { applyChanges } from './actions';
import { Segmented } from './bits';
import { SheetFrame } from './Sheets';

const TELL: Record<RestoreMode, string> = {
  add: 'Adds what is missing. Anything already here stays as it is.',
  update: 'Adds what is missing. Where both have the same post, the backup’s version wins.',
  replace: 'Makes everything match the backup. What isn’t in it is deleted.',
};

export function BackupSheet() {
  const s = store.value;
  const [file, setFile] = useState<{ backup: Backup; unreadable: number } | null>(null), [mode, setMode] = useState<RestoreMode>('add');
  const [error, setError] = useState(''), [busy, setBusy] = useState(''), [armed, arm] = useState(false);

  const save = async (name: string, make: () => string | Promise<string>) => {
    if (!s?.saveFile) return;
    setError(''); setBusy('Saving…');
    try { if (await s.saveFile(name, await make())) say('Backup file ready'); }
    catch { setError('The file could not be saved here. Try opening this page in a browser on a computer.'); }
    setBusy('');
  };
  const everything = async () => {
    const images: Record<string, string> = {};
    if (s?.readImage) for (const id of new Set(allPosts.value.map((p) => p.image).filter((x): x is string => !!x))) { const b = await s.readImage(id); if (b) images[id] = await toDataUrl(b); }
    return JSON.stringify(makeBackup(allPosts.value, [...pages.value.values()], new Date().toISOString(), images), null, 1);
  };
  const csv = (list: Post[]) => writeCsv(list, (p) => pages.value.get(p.page ?? '')?.handle ?? p.page ?? '');
  const open = async (f?: File) => {
    if (!f) return;
    setError(''); arm(false);
    try { setFile(readBackup(await f.text())); } catch (e) { setError((e as Error).message); }
  };

  const plan = file && planRestore(file.backup, { posts: posts.value, pages: pages.value }, mode);
  const restore = async () => {
    if (!s || !file || !plan) return;
    if (plan.deleted && !armed) return arm(true);
    setError(''); setBusy('Restoring…');
    const inUse = new Set(allPosts.value.map((p) => p.image)), images = file.backup.images ?? {};
    const { failed, done, back } = await applyChanges(plan.changes, async ({ data }) => {
      const image = (data as Post | null)?.image, bytes = image && !inUse.has(image) && s.upload && images[image] ? toBlob(images[image]) : null;
      return bytes ? { ...data, image: await s.upload!(bytes, image) } : data;
    }, (n) => setBusy(`Restoring ${n} of ${plan.changes.length}…`));
    setBusy(''); arm(false);
    const undo = () => void back().catch(sayFailed);
    if (failed) { if (done) say(`${done} of ${plan.changes.length} changes were made`, undo); setError('The restore stopped before the end. Try again to finish it.'); return; }
    sheet.value = null;
    say('Backup restored', undo);
  };

  const facts = plan && [plan.added && `${plan.added} added`, plan.updated && `${plan.updated} updated`, plan.deleted && `${plan.deleted} deleted`].filter(Boolean).join(', ');
  return (
    <SheetFrame top={<h3>Back up or restore</h3>} close="Close">
      <div class="form">
        {!file && <>
          <section class="part"><h3>Back up</h3>
            {s?.saveFile ? <>
              <p>Saves every post and page with their numbers, older numbers, notes and dates.{!s.readImage && ' Cover pictures stay on this page and aren’t in the file.'}</p>
              <div><button class="primary" disabled={!!busy} onClick={() => save(`content-backup-${today()}.json`, everything)}>Save a full backup</button></div>
              <p class="mut">For a spreadsheet, save a CSV. It can’t restore everything, but Import from a file can read it.</p>
              <div class="actions"><button disabled={!!busy || !ourPosts.value.length} onClick={() => save(`our-posts-${today()}.csv`, () => csv(ourPosts.value))}>Our posts (CSV)</button><button disabled={!!busy || !outsidePosts.value.length} onClick={() => save(`saved-posts-${today()}.csv`, () => csv(outsidePosts.value))}>Saved posts (CSV)</button></div>
            </> : <p>Files can’t be saved in this view.</p>}
          </section>
          <section class="part"><h3>Restore</h3><p>Choose a full backup you saved earlier. You’ll see what changes before anything is saved.</p>
            <div><label class="button">Choose a backup<input type="file" accept=".json,application/json" onChange={(e) => open(e.currentTarget.files?.[0])} /></label></div></section>
        </>}
        {file && plan && <>
          <p>This backup has {plural(file.backup.posts.length, 'post')} and {plural(file.backup.pages.length, 'page')}.{file.unreadable > 0 && ` ${plural(file.unreadable, 'row')} couldn’t be read and will be left out.`}</p>
          <Segmented label="How to restore" value={mode} options={[['add', 'Add missing'], ['update', 'Add and update'], ['replace', 'Replace all']]} onChange={(m) => { setMode(m); arm(false); }} />
          <p class="mut">{TELL[mode]}</p>
          <p role="status">{facts ? `Posts and pages: ${facts}.` : 'Nothing would change.'}</p>
        </>}
        {error && <p class="error" role="alert">{error}</p>}
        {file && plan && <div class="actions stick"><button class="primary" disabled={!!busy || !plan.changes.length} onClick={restore}>{busy || (armed ? `Tap again to delete ${plan.deleted}` : 'Restore')}</button><button disabled={!!busy} onClick={() => { setFile(null); setError(''); }}>Choose another file</button></div>}
      </div>
    </SheetFrame>
  );
}
