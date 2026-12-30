import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Post } from '../data/types';
import { STAT_KEYS } from '../data/types';
import { statLabel } from '../lib/edit';
import { short } from '../lib/text';
import { sheet, store } from '../state';

const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', settings: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5.5v5M9 13.5v5', close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', open: 'M9 5l7 7-7 7', back: 'M15 5l-7 7 7 7', down: 'M6 9l6 6 6-6',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
export const Dot = ({ post }: { post: Post }) => <i class={post.kind === 'ours' ? 'dot ours' : 'dot'} />;

export function useImage(id?: string) {
  const [url, set] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    set(null);
    if (id) void Promise.resolve(store.value?.imageUrl(id) ?? null).then((u) => live && set(u));
    return () => { live = false; };
  }, [id, store.value]);
  return url;
}
export function Cover({ post }: { post: Pick<Post, 'image' | 'title' | 'hook' | 'kind'> }) {
  const url = useImage(post.image);
  return url ? <img class="cover" loading="lazy" alt="" src={url} /> : <span class={post.kind === 'ours' ? 'cover text ours' : 'cover text'}><span>{post.hook || post.title}</span></span>;
}
export const Numbers = ({ post, max = 4 }: { post: Post; max?: number }) => {
  const shown = STAT_KEYS.filter((k) => post.stats?.[k] != null).slice(0, max);
  return shown.length ? (
    <span class="nums">{shown.map((k) => { const n = post.stats![k]!, l = statLabel(k).toLowerCase(); return <span key={k}><b>{short(n)}</b> {n === 1 && l !== 'reach' ? l.slice(0, -1) : l}</span>; })}</span>
  ) : null;
};
type Option = [string, string];
export const Select = ({ label, value, options, onChange, showLabel }: { label: string; value: string; options: Option[]; onChange(v: string): void; showLabel?: boolean }) => (
  <label class={showLabel ? 'field' : 'pick'}>{showLabel && label}
    <span class="select"><select aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)}>{options.map(([k, l]) => <option key={k} value={k} selected={k === value}>{l}</option>)}</select><Icon name="down" /></span>
  </label>
);
export const Segmented = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(v: T): void }) => (
  <div class="segmented" role="group" aria-label={label}>{options.map(([k, l]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>
);
export const Head = ({ title, text, children }: { title: string; text: string; children?: ComponentChildren }) => (
  <header class="head"><div><h2>{title}</h2><p class="mut">{text}</p></div>{children}</header>
);
export const openPost = (id: string) => (sheet.value = { t: 'post', id });
export const Row = ({ post, detail, right }: { post: Post; detail?: string; right?: string }) => (
  <button class="row" onClick={() => openPost(post.id)}>
    {post.image ? <Cover post={post} /> : <span class={post.kind === 'ours' ? 'cover blank ours' : 'cover blank'} />}
    <span><b>{post.title}</b>{detail && <span class="mut">{detail}</span>}</span><span class="mut right">{right}</span>
  </button>
);
