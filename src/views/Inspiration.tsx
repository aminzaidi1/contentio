import { useSignal } from '@preact/signals';
import type { Post } from '../data/types';
import { median, MEASURES, type MeasureKey } from '../lib/stats';
import { full, plural, short } from '../lib/text';
import { ledTo, outsidePosts, pageName, pages, setUi, sheet, ui } from '../state';
import { Cover, Dot, Head, Numbers, openPost, Segmented, Select } from '../ui/bits';

const SORTS: [string, string][] = [['likes', 'Most likes'], ['commentRate', 'Most comments per like'], ['likeRate', 'Most likes per follower'], ['new', 'Newest saved'], ['unused', 'Not used yet']];

export function Inspiration() {
  const u = ui.value;
  return (
    <div class="wrap">
      <Head title="Inspiration" text={u.inspiration === 'posts' ? 'Posts we like, what to borrow from each, and which of ours came from them.' : 'Whole pages we look up to, with the posts we saved from each.'}>
        <Segmented label="Show" value={u.inspiration} options={[['posts', 'Posts'], ['pages', 'Pages']]} onChange={(v) => setUi({ inspiration: v })} />
      </Head>
      {u.inspiration === 'posts' ? <Posts /> : <Pages />}
    </div>
  );
}

function Posts() {
  const query = useSignal(''), u = ui.value, q = query.value.toLowerCase();
  const themes = [...new Set(outsidePosts.value.map((p) => p.theme).filter((x): x is string => !!x))].sort();
  const sort = (u.inspirationSort in MEASURES ? u.inspirationSort : 'likes') as MeasureKey;
  const rank = (p: Post) => MEASURES[sort].of(p, pages.value.get(p.page ?? '')) ?? -1;
  const list = outsidePosts.value
    .filter((p) => (!u.inspirationTheme || p.theme === u.inspirationTheme) && (!q || [p.title, p.works, p.keyword, p.angle, pageName(p.page)].join(' ').toLowerCase().includes(q)) && (u.inspirationSort !== 'unused' || !ledTo(p.id).length))
    .sort((a, b) => (u.inspirationSort === 'new' ? (b.addedOn ?? b.statsOn ?? '').localeCompare(a.addedOn ?? a.statsOn ?? '') : rank(b) - rank(a)));
  return (
    <>
      <div class="tools">
        <input type="search" placeholder="Search saved posts" aria-label="Search saved posts" value={query.value} onInput={(e) => (query.value = e.currentTarget.value)} />
        <Select label="Category" value={u.inspirationTheme} options={[['', 'All categories'], ...themes.map((t) => [t, t] as [string, string])]} onChange={(v) => setUi({ inspirationTheme: v })} />
        <Select label="Sort" value={u.inspirationSort} options={SORTS} onChange={(v) => setUi({ inspirationSort: v })} />
      </div>
      <div><button onClick={() => (sheet.value = { t: 'edit-import' })}>Import from a file</button></div>
      {list.length ? (
        <div class="wall">{list.map((p) => <button class="card" key={p.id} onClick={() => openPost(p.id)}><Cover post={p} /><span class="who"><Dot post={p} />{pageName(p.page)}</span><b>{p.title}</b><Numbers post={p} /></button>)}</div>
      ) : <p class="note">{outsidePosts.value.length ? 'No saved posts match.' : 'Nothing saved yet. Add a post you like, with a screenshot and its numbers.'}</p>}
    </>
  );
}

function Pages() {
  const rows = [...pages.value.values()].filter((g) => g.kind !== 'ours').map((page) => ({ page, posts: outsidePosts.value.filter((p) => p.page === page.id) }))
    .sort((a, b) => b.posts.length - a.posts.length || (b.page.followers ?? 0) - (a.page.followers ?? 0));
  return (
    <>
      <div><button onClick={() => (sheet.value = { t: 'edit-page', fields: {} })}>Add a page</button></div>
      <div class="pages">
        {rows.map(({ page, posts }) => {
          const rate = median(posts.map((p) => MEASURES.likeRate.of(p, page))), covers = posts.filter((p) => p.image).slice(0, 4);
          return (
            <button class="page" key={page.id} onClick={() => (sheet.value = { t: 'page', id: page.id })}>
              <h3>{page.name}</h3>
              <span class="mut">{page.followers ? short(page.followers) + ' followers' : 'Followers not added'}, {plural(posts.length, 'saved post')}{rate != null && `, ${full(rate)} likes per 100 followers`}</span>
              {covers.length > 0 && <span class="thumbs">{covers.map((p) => <Cover key={p.id} post={p} />)}</span>}
              {page.notes && <span>{page.notes}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
