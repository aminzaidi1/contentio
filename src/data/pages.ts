/* The artifact database hands over at most 1,000 rows a query and has no cursor, so a big collection is read through
   a chain of live windows. Each window is sorted by one field and starts at the value the window before it ended on. */
export interface Snap { id: string; exists: boolean; data(): object | undefined }
export interface Query {
  where(field: string, op: string, value: unknown): Query;
  orderBy(field: string): Query;
  limit(n: number): Query;
  onSnapshot(next: (s: { docs: Snap[]; empty: boolean; metadata: { fromCache: boolean } }) => void, fail: () => void): () => void;
}
export const WINDOW = 1000;
interface Win { from?: string; rows: Snap[]; answered: boolean; cut: boolean; stop(): void }

/**
 * Watches every row of a collection. `next` gets all rows once each window has answered, and again on every change.
 * `complete` is false when rows are known to be missing: a full window whose rows all share one value, or have none, can't be continued.
 */
export function watchAll(all: Query, field: string, next: (rows: Snap[], complete: boolean) => void, fail: () => void, size = WINDOW): () => void {
  const wins: Win[] = [];
  let dead = false;
  const close = (from: number) => wins.splice(from).forEach((w) => w.stop());
  const emit = () => {
    if (!wins.every((w) => w.answered)) return;
    const rows = new Map<string, Snap>();
    for (const w of wins) for (const d of w.rows) if (!rows.has(d.id)) rows.set(d.id, d);
    next([...rows.values()], !wins.some((w) => w.cut));
  };
  const open = (i: number, from?: string) => {
    const old = wins[i];
    old?.stop();
    // A window that moves keeps showing its old rows until the new ones arrive, so nothing flickers out.
    const w: Win = { from, rows: old?.rows ?? [], answered: old?.answered ?? false, cut: false, stop() {} };
    wins[i] = w;
    const start = from === undefined ? all : all.where(field, '>=', from);
    const stop = start.orderBy(field).limit(size).onSnapshot((s) => {
      if (dead || wins[i] !== w) return;
      // An empty cached answer says nothing about what is stored, so wait for the real one.
      if (s.metadata.fromCache && s.empty) return;
      w.rows = s.docs; w.answered = true;
      const last = (s.docs.at(-1)?.data() as Record<string, unknown> | undefined)?.[field];
      const full = s.docs.length >= size;
      w.cut = full && (typeof last !== 'string' || last === from);
      if (!full || w.cut) close(i + 1);
      else if (wins[i + 1]?.from !== last) open(i + 1, last as string);
      emit();
    }, () => { if (!dead && wins[i] === w) { dead = true; close(0); fail(); } });
    w.stop = stop;
    if (dead || wins[i] !== w) stop();
  };
  open(0);
  return () => { dead = true; close(0); };
}
