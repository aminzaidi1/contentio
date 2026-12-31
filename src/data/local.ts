import { seed } from './seed';
import type { Collection, Page, Post, Store } from './types';

/* Keeps everything in this browser, so the app runs with no account and no server. */
const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('contentio', 2);
    r.onupgradeneeded = (e) => {
      for (const n of ['posts', 'pages', 'images']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n);
      const t = r.transaction!;
      // Version 1 seeded made-up demo posts. Replace only rows still labelled as demo data, keep anything the owner added or edited into real use, and add the ThinkBridge seed where it is missing.
      if (e.oldVersion === 1) {
        for (const n of ['posts', 'pages'] as const) {
          const cursor = t.objectStore(n).openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) return;
            const row = c.value as { source?: string; notes?: string };
            if (row.source === 'Demo data' || row.notes === 'Your own page. Rename it to match yours.' || String(c.key).startsWith('demo.')) c.delete();
            c.continue();
          };
        }
      }
      for (const { id, ...p } of seed.posts) t.objectStore('posts').add(p, id).onerror = (ev) => ev.preventDefault();
      for (const { id, ...p } of seed.pages) t.objectStore('pages').add(p, id).onerror = (ev) => ev.preventDefault();
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function localStore(): Promise<Store> {
  const db = await open();
  const at = (n: string, mode: IDBTransactionMode = 'readonly') => db.transaction(n, mode).objectStore(n);
  const watchers = new Map<Collection, Set<() => void>>();
  const changed = (n: Collection) => watchers.get(n)?.forEach((f) => f());
  const urls = new Map<string, string>();
  return {
    watch<T extends Post | Page>(name: Collection, next: (rows: T[], complete: boolean) => void, fail: () => void) {
      const push = async () => {
        try {
          const s = at(name);
          const [ids, rows] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
          next(rows.map((d, i) => ({ ...d, id: String(ids[i]) })), true);
        } catch { fail(); }
      };
      if (!watchers.has(name)) watchers.set(name, new Set());
      watchers.get(name)!.add(push);
      void push();
      return () => void watchers.get(name)!.delete(push);
    },
    get: async <T>(name: Collection, id: string) => ((await done(at(name).get(id))) as T) ?? null,
    async set(name, id, data) { await done(at(name, 'readwrite').put(data, id)); changed(name); },
    async remove(name, id) { await done(at(name, 'readwrite').delete(id)); changed(name); },
    async imageUrl(id) {
      if (!urls.has(id)) {
        const b = (await done(at('images').get(id))) as Blob | undefined;
        if (!b) return null;
        urls.set(id, URL.createObjectURL(b));
      }
      return urls.get(id)!;
    },
    async upload(image, id = crypto.randomUUID()) { await done(at('images', 'readwrite').put(image, id)); return id; },
    readImage: async (id) => ((await done(at('images').get(id))) as Blob | undefined) ?? null,
    async saveFile(name, text) {
      const url = URL.createObjectURL(new Blob([text])), a = Object.assign(document.createElement('a'), { href: url, download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return true;
    },
    readScreenshot: null,
    suggestHooks: null,
    nameDesign: null,
  };
}
