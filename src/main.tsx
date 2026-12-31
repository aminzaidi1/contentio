import { render, type HTMLAttributes } from 'preact';
import { artifactStore } from './data/artifact';
import { localStore } from './data/local';
import type { Page, Post } from './data/types';
import { Graph } from './graph/Graph';
import { allPosts, cutShort, dueForNumbers, pages, posts, problem, ready, say, setUi, sheet, store, TABS, toast, ui, type Tab } from './state';
import './style.css';
import { draftOf } from './ui/draft';
import { Sheets } from './ui/Sheets';
import { Inspiration } from './views/Inspiration';
import { OurPosts } from './views/OurPosts';
import { WhatWorks } from './views/WhatWorks';

declare module 'preact' { namespace JSX { interface IntrinsicElements { 'claude-header': HTMLAttributes<HTMLElement> } } }

const Tabs = () => <nav class="tabs" aria-label="Views">{TABS.map(([k, label]) => <a key={k} href={'#' + k} aria-current={ui.value.tab === k ? 'page' : undefined}>{label}{k === 'ours' && dueForNumbers.value.length > 0 && <span class="badge" aria-label={`, ${dueForNumbers.value.length} waiting for numbers`} />}</a>)}</nav>;

function App() {
  const tab = ui.value.tab, View = { graph: null, inspiration: Inspiration, ours: OurPosts, works: WhatWorks }[tab];
  return (
    <>
      <claude-header class="top"><h1>Content graph</h1><Tabs /><button class="primary" onClick={() => (sheet.value = { t: 'edit-post', draft: draftOf({ kind: tab === 'ours' ? 'ours' : 'outside' }) })}>Add a post</button></claude-header>
      {cutShort.value.length > 0 && <p class="cut" role="alert">Some {cutShort.value.join(' and ')} aren’t shown, because too many share the same {cutShort.value.includes('posts') ? 'title' : 'name'}. Nothing was deleted.</p>}
      <main>
        <div class="view" hidden={tab !== 'graph'}><Graph /></div>
        {View && <div class="view scroll" key={tab}>{problem.value ? <p class="wrap">{problem.value}</p> : ready.value ? <View /> : <p class="wrap mut">Loading your posts…</p>}</div>}
      </main>
      <Tabs />
      <Sheets />
      {toast.value && <div class="toast" role="status"><span>{toast.value.text}</span>{toast.value.undo && <button onClick={() => { toast.value!.undo!(); toast.value = null; }}>Undo</button>}</div>}
    </>
  );
}

const route = () => { const t = location.hash.slice(1); if (TABS.some(([k]) => k === t)) setUi({ tab: t as Tab }); };

async function start(saved?: unknown) {
  const before = saved as { ui?: typeof ui.value; sheet?: typeof sheet.value } | undefined;
  if (before?.ui) setUi(before.ui);
  route();
  addEventListener('hashchange', route);
  render(<App />, document.getElementById('app')!);

  // Inside Claude, only the page's own database counts. Anywhere else, use this browser.
  const s = window.claude ? await artifactStore() : await localStore().catch(() => null);
  if (!s) { problem.value = window.claude ? 'Your saved posts could not be loaded. Open this page while signed in to Claude.' : 'This browser won’t let the page keep data. Try a normal window instead of a private one.'; return; }
  store.value = s;
  const seen = new Set<string>();
  const arrived = (name: string) => {
    seen.add(name);
    if (seen.size < 2 || ready.value) return;
    // Covers with a known style are best seen side by side, so open that way when there are some.
    if (!before?.ui && allPosts.value.filter((p) => p.image && p.design).length >= 5) setUi({ groupBy: 'design' });
    problem.value = ''; ready.value = true;
    if (before?.sheet) sheet.value = before.sheet;
  };
  const whole = (name: string, complete: boolean) => { if (cutShort.value.includes(name) === complete) cutShort.value = complete ? cutShort.value.filter((n) => n !== name) : [...cutShort.value, name]; };
  const failed = () => { if (ready.value) say('Live updates stopped. Reopen the page to refresh.'); else problem.value = 'Your saved posts could not be loaded. Close and reopen the page.'; };
  s.watch<Post>('posts', (rows, complete) => { posts.value = new Map(rows.map((r) => [r.id, r])); whole('posts', complete); arrived('posts'); }, failed);
  s.watch<Page>('pages', (rows, complete) => { pages.value = new Map(rows.map((r) => [r.id, r])); whole('pages', complete); arrived('pages'); }, failed);
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ui: ui.value, sheet: sheet.value }));
if (hot?.ready) hot.ready(start); else void start(hot?.data);
