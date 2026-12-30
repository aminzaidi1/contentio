import type { Post } from '../data/types';
import { hasStats } from './stats';
import { today } from './text';

/** Numbers read sooner than this after posting are still moving, so they are asked for again. */
export const SETTLE_DAYS = 7;

const parse = (day: string) => new Date(day + 'T12:00');
export function addDays(day: string, n: number): string { const d = parse(day); d.setDate(d.getDate() + n); return today(d); }
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);

/** Why a post is waiting for numbers, or null when it isn't. */
export function numbersDue(p: Post, day: string): string | null {
  if (p.kind !== 'ours' || p.status !== 'Posted') return null;
  const age = p.postedOn ? daysBetween(p.postedOn, day) : null;
  if (!hasStats(p)) return age == null ? 'No numbers yet' : age >= SETTLE_DAYS ? `Up for ${age} days` : null;
  return p.postedOn && age! >= SETTLE_DAYS && p.statsOn && daysBetween(p.postedOn, p.statsOn) < SETTLE_DAYS ? 'Has early numbers only' : null;
}

/** Gives each post a day from `start`, filling every day up to `perDay` and counting what is already planned. */
export function spread(posts: Post[], planned: Post[], start: string, perDay: number): Map<string, string> {
  const load = new Map<string, number>(), out = new Map<string, string>();
  for (const p of planned) if (p.plannedOn) load.set(p.plannedOn, (load.get(p.plannedOn) ?? 0) + 1);
  let day = start;
  for (const p of posts) {
    while ((load.get(day) ?? 0) >= perDay) day = addDays(day, 1);
    out.set(p.id, day);
    load.set(day, (load.get(day) ?? 0) + 1);
  }
  return out;
}

/** The weeks of a month, Monday first, padded with the days around it. `month` is YYYY-MM. */
export function monthDays(month: string): string[] {
  const first = month + '-01', lead = (parse(first).getDay() + 6) % 7;
  const last = parse(first); last.setMonth(last.getMonth() + 1, 0);
  return Array.from({ length: Math.ceil((lead + last.getDate()) / 7) * 7 }, (_, i) => addDays(first, i - lead));
}
export function shiftMonth(month: string, n: number): string { const d = parse(month + '-01'); d.setMonth(d.getMonth() + n); return today(d).slice(0, 7); }

/** The day a post belongs to on the calendar. */
export const dayOf = (p: Post) => (p.status === 'Posted' ? p.postedOn : p.plannedOn);
