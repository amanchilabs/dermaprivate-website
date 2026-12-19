// Browser-local preferred retailers. Stored only after the visitor chooses one; never sent anywhere; no account.
const KEY = 'dp-preferred-retailers';
const MAX = 10;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length <= 80).slice(0, MAX) : []; } catch { return []; } };
export const preferredRetailers = () => read();
export const isPreferred = (id) => read().includes(id);
export function setPreferred(id, on) {
  let ids = read().filter((x) => x !== id);
  if (on) { if (ids.length >= MAX) return { ok: false, reason: `You can prefer up to ${MAX} retailers.` }; ids = [...ids, id]; }
  try { ids.length ? localStorage.setItem(KEY, JSON.stringify(ids)) : localStorage.removeItem(KEY); } catch { return { ok: false, reason: 'Your browser did not allow saving this choice.' }; }
  return { ok: true };
}
export function clearPreferred() { try { localStorage.removeItem(KEY); } catch { /* unavailable */ } }
/** Preferred retailers first (in the order chosen), then the rest unchanged. Stable. */
export function preferredFirst(rows, idOf) {
  const prefs = read();
  const rank = (r) => { const i = prefs.indexOf(idOf(r)); return i === -1 ? prefs.length : i; };
  return rows.map((r, i) => [r, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
