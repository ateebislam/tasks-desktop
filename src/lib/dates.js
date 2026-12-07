/* Date helpers. Dates are stored as text like "2026-12-07" (toISO and fromISO convert), so they
   sort correctly and mean the same day on every PC. */

/* Calendar + Date Picker */
export const pad = n => String(n).padStart(2, '0');
export const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fmtDay = ms => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });

/* Buckets timeline: one row per bucket in planned order, a bar from its planned start to end.
   Drag a bar to move it, drag an edge to change its length; click an empty lane to plan a bucket. */
const DAY = 86400000;
export const mondayOf = d => { const x = startOfDay(d); return addDays(x, -((x.getDay() + 6) % 7)); };
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
export const shortDate = iso => fromISO(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
