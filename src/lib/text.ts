export const full = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 1 : 0 }));

export function short(n: number | null | undefined): string {
  if (n == null) return '–';
  const cut = (x: number) => x.toFixed(1).replace(/\.0$/, '');
  return n >= 1e6 ? cut(n / 1e6) + 'M' : n >= 1e4 ? cut(n / 1e3) + 'K' : full(n);
}

/** Reads "453", "12,400", "12K" and "1.2m". Null when blank, NaN when it isn't a number. */
export function parseCount(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/[,\s]/g, '');
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)([km]?)$/);
  return m ? Math.round(Number(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1)) : NaN;
}

/** Turns "@Name", a profile link or a bare name into the plain handle. */
export const parseHandle = (s: string) =>
  s.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?].*$/, '').replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._]/g, '');

export const safeLink = (u?: string) => (u && /^https:\/\//.test(u) ? u : '');

/** The local date as YYYY-MM-DD. */
export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const niceDate = (s?: string) => (s && /^\d{4}-\d\d-\d\d$/.test(s) ? new Date(s + 'T12:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
