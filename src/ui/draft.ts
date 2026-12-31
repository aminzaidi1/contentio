import { STAT_KEYS, type Post } from '../data/types';
import { pages, type PostDraft } from '../state';

/** The form's starting values for a post, or for a new one that borrows some fields. */
export function draftOf(p: Partial<Post> & { kind: Post['kind'] }): PostDraft {
  const fields: Record<string, string> = {};
  for (const k of ['title', 'hook', 'link', 'status', 'theme', 'angle', 'design', 'format', 'keyword', 'postedOn', 'plannedOn', 'works', 'notes'] as const) fields[k] = p[k] ?? '';
  for (const k of STAT_KEYS) fields[k] = p.stats?.[k] != null ? String(p.stats[k]) : '';
  fields.status ||= 'Idea';
  fields.page = p.kind === 'ours' || !p.page ? '' : pages.value.get(p.page)?.handle || p.page;
  return { kind: p.kind, fields, inspiredBy: [...(p.inspiredBy ?? [])], image: p.image };
}
