// "Can't make it": a student tells the organisation they will miss one session, with an optional reason.
// The organisation sees it on the calendar and the attendance sheet, and marks them Absent (no hours).
// Demo: kept in this browser tab only, key 'cantmake' = { "title|date": { name: { why, at } } }.
const KEY = 'cantmake';
export const ME = 'Aisha T.'; // demo student: the first sample volunteer on every roster
const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (all) => { try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* demo only */ } };

/** Everyone who said they can't make this session: { name: { why, at } } */
export const cantMake = (title, date) => read()[`${title}|${date}`] || {};

export function setCantMake(title, date, name, why) {
  const all = read(), k = `${title}|${date}`;
  all[k] = { ...(all[k] || {}), [name]: { why: why.trim(), at: new Date().toISOString() } };
  write(all);
}

export function undoCantMake(title, date, name) {
  const all = read(), k = `${title}|${date}`;
  if (!all[k]) return;
  delete all[k][name];
  if (!Object.keys(all[k]).length) delete all[k];
  write(all);
}
