import type { Post } from '../data/types';
import { clean } from '../lib/edit';
import { say, sayFailed, store } from '../state';

/** Runs jobs a few at a time, so a big import doesn't flood the store. */
export async function inTurn<T>(jobs: T[], run: (job: T) => Promise<void>, width = 5): Promise<void> {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async () => { for (let j = queue.shift(); j !== undefined; j = queue.shift()) await run(j); }));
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
