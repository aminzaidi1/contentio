import type { Post } from '../data/types';
import type { Change } from '../lib/backup';
import { clean } from '../lib/edit';
import { say, sayFailed, store } from '../state';

/** Runs jobs a few at a time, so a big import doesn't flood the store. */
export async function inTurn<T>(jobs: T[], run: (job: T) => Promise<void>, width = 5): Promise<void> {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async () => { for (let j = queue.shift(); j !== undefined; j = queue.shift()) await run(j); }));
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Tries again when the store says it is busy, which a big restore can cause. */
async function patiently(run: () => Promise<void>): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await run(); } catch (e) {
      if (i > 4 || !['resource_exhausted', 'unavailable'].includes((e as { code?: string })?.code ?? '')) throw e;
      await wait(500 * 2 ** i * (1 + Math.random()));
    }
  }
}

/** Writes and deletes whole rows. Pages go first, because posts point at them. Returns a way to put everything back. */
export async function applyChanges(changes: Change[], each: (c: Change) => Promise<object | null>, step: (n: number) => void): Promise<{ failed: unknown; done: number; back: () => Promise<void> }> {
  const s = store.value!, made: Change[] = [];
  const put = (from: Change['from'], id: string, data: object | null) => patiently(() => (data ? s.set(from, id, data) : s.remove(from, id)));
  const back = () => inTurn([...made], (c) => put(c.from, c.id, c.old));
  let failed: unknown = null;
  try { await inTurn(changes, async (c) => { await put(c.from, c.id, await each(c)); made.push(c); step(made.length); }); } catch (e) { failed = e ?? true; }
  return { failed, done: made.length, back };
}

/** Changes some fields on some posts, and offers to put them back. */
export async function patchPosts(changes: [string, Partial<Post>][], done: string): Promise<void> {
  const s = store.value;
  if (!s) return;
  const before: [string, object][] = [];
  const back = () => void inTurn(before, ([id, old]) => s.set('posts', id, old)).catch(sayFailed);
  try {
    await inTurn(changes, async ([id, patch]) => {
      const old = await s.get<Post>('posts', id);
      if (!old) return;
      const { id: _id, ...rest } = old;
      await s.set('posts', id, clean({ ...rest, ...patch }));
      before.push([id, rest]);
    });
    say(done, back);
  } catch (e) { if (before.length) say('Only some of that was saved.', back); else sayFailed(e); }
}
