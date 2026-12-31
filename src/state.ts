import { computed, signal } from '@preact/signals';
import type { Page, Post, Store } from './data/types';
import { DESIGNS, SKIPPED } from './data/types';
import { numbersDue } from './lib/plan';
import type { MeasureKey, SizeKey } from './lib/stats';
import { today } from './lib/text';

export const TABS = [['graph', 'Graph'], ['inspiration', 'Inspiration'], ['ours', 'Our posts'], ['works', 'What works']] as const;
export type Tab = (typeof TABS)[number][0];
export type GroupBy = 'theme' | 'page' | 'format' | 'angle' | 'design';

export const store = signal<Store | null>(null);
export const posts = signal<Map<string, Post>>(new Map());
export const pages = signal<Map<string, Page>>(new Map());
export const ready = signal(false);
export const problem = signal('');
/** Collections the store couldn't hand over in full. */
export const cutShort = signal<string[]>([]);

/** Everything about where you are in the app. Kept in one object so it can be saved and put back. */
export const ui = signal({
  tab: 'graph' as Tab,
  /** The canvas shows every cover at once. Threads shows posts as marks tied to their group. */
  view: 'canvas' as 'canvas' | 'threads', tileBy: 'auto' as SizeKey,
  groupBy: 'theme' as GroupBy,
  showOutside: true, showOurs: true, showThreads: true, showSkipped: false,
  nodeSize: 1, spread: 1, length: 1, list: true, motion: true,
  inspiration: 'posts' as 'posts' | 'pages', inspirationSort: 'likes', inspirationTheme: '',
  ours: 'pipeline' as 'pipeline' | 'calendar' | 'hooks', hooksFrom: 'all',
  works: 'results' as 'results' | 'next', sizeBy: 'likes' as MeasureKey,
  measure: 'commentRate' as MeasureKey, splitBy: 'design' as 'design' | 'keyword' | 'theme' | 'angle' | 'format',
  compareOurs: '', compareOutside: '',
});
export const setUi = (patch: Partial<typeof ui.value>) => { ui.value = { ...ui.value, ...patch }; };

export interface PostDraft { kind: Post['kind']; fields: Record<string, string>; inspiredBy: string[]; image?: string; /** Shows only the numbers, for a quick update. */ quick?: boolean }
export type Sheet =
  | { t: 'post'; id: string }
  | { t: 'page'; id: string }
  | { t: 'edit-post'; id?: string; draft: PostDraft }
  | { t: 'edit-import' }
  | { t: 'edit-backup' }
  | { t: 'edit-page'; id?: string; fields: Record<string, string> };
export const sheet = signal<Sheet | null>(null);

export const toast = signal<{ text: string; undo?: () => void } | null>(null);
let toastTimer = 0;
export function say(text: string, undo?: () => void) {
  toast.value = { text, undo };
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = null), undo ? 8000 : 4000);
}
export const sayFailed = (e: unknown) =>
  say((e as { code?: string })?.code === 'quota_exceeded' ? 'Storage is full, so this was not saved.' : 'That did not save. Check your connection and try again.');

export const allPosts = computed(() => [...posts.value.values()]);
export const ourPosts = computed(() => allPosts.value.filter((p) => p.kind === 'ours'));
export const outsidePosts = computed(() => allPosts.value.filter((p) => p.kind !== 'ours'));
export const ownPageId = computed(() => [...pages.value.values()].find((p) => p.kind === 'ours')?.id ?? 'me');

/** Posted posts still waiting for their numbers. */
export const dueForNumbers = computed(() => { const day = today(); return ourPosts.value.filter((p) => numbersDue(p, day)); });

export const isSkipped = (p: Post) => (SKIPPED as readonly string[]).includes(p.status ?? '');
export const pageName = (id?: string) => pages.value.get(id ?? '')?.name || (id ? '@' + id : 'Unknown page');
export const ledTo = (id: string) => allPosts.value.filter((p) => p.inspiredBy?.includes(id));
export const known = (key: 'theme' | 'angle' | 'design') => [...new Set(allPosts.value.map((p) => p[key]).filter((x): x is string => !!x))].sort();
/** The design styles to choose from: the starting list, then any others in use. */
export const designNames = () => [...new Set([...Object.keys(DESIGNS), ...known('design')])];
export const groupOf = (p: Post, by: GroupBy) => (by === 'page' ? pageName(p.page) : p[by] || { theme: 'No category', format: 'No format yet', angle: 'No angle yet', design: 'No style yet' }[by]);
