// My roles, for approved organisations: a "Posted roles" tab (list + calendar) and a "Post a role" tab.
// Demo: roles are kept in this tab. Signed in as an approved organisation (org-live.js sets window.orgLive), roles save for real.
import { onlineAt, webLink } from './online.js';
const apply = document.querySelector('form.join__form'), done = document.querySelector('.join__done');
const post = document.querySelector('.post'), form = post.querySelector('form');
const panels = [apply, done, post];
const only = (el) => { panels.forEach((p) => { p.hidden = p !== el; }); document.querySelector('.join').classList.toggle('is-mine', el === post); // logged in: calendar replaces the intro on the left
  document.querySelector('.join__login').hidden = el !== apply; scrollTo({ top: 0 }); el.querySelector('h2').focus(); };
const org = () => apply.elements.centre.value.trim() || (() => { try { return sessionStorage.getItem('org') || ''; } catch { return ''; } })();
const count = () => { if (window.orgRoles) return window.orgRoles.length; try { return JSON.parse(sessionStorage.getItem('posted') || '[]').length; } catch { return 0; } };

/* Tabs: arrow keys move between them, like any tab list */
const tabs = [...post.querySelectorAll('[role=tab]')];
function tab(name, focus) {
  tabs.forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    if (on && focus) t.focus();
  });
}
post.querySelector('[role=tablist]').addEventListener('click', (e) => { const t = e.target.closest('[role=tab]'); if (t) { post.querySelector('[data-done]').hidden = true; tab(t.dataset.tab); } });
post.querySelector('[role=tablist]').addEventListener('keydown', (e) => {
  const i = tabs.indexOf(e.target), n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (i < 0 || !n) return;
  e.preventDefault(); tab(tabs[(i + n + tabs.length) % tabs.length].dataset.tab, true);
});
post.addEventListener('click', (e) => { const go = e.target.closest('[data-go]'); if (go) tab(go.dataset.go, true); });

function enter(email) {
  const name = org();
  try { if (name) sessionStorage.setItem('org', name); } catch { /* demo only */ }
  post.querySelector('[data-org]').textContent = name ? `Approved: ${name}` : 'Approved organisation';
  const who = post.querySelector('[data-who]');
  who.hidden = !email; who.textContent = email ? `Logged in as ${email}` : '';
  const logo = apply.querySelector('[data-up=logo] img'), mine = post.querySelector('[data-orglogo]');
  mine.hidden = !logo; if (logo) mine.src = logo.src;
  tab(count() ? 'posted' : 'new');
  only(post);
}
done.querySelector('[data-approve]').addEventListener('click', () => enter(apply.elements.email.value.trim()));
window.orgEnter = enter; window.orgOnly = only;
const box = form.querySelector('[data-cal]');
const q = box.closest('.q'), field = q.querySelector('[name=dates]');
const grid = box.querySelector('.datecal__grid'), title = box.querySelector('.datecal__month');
const clear = box.querySelector('[data-clear]'), list = box.querySelector('.datecal__picked');

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const short = (s) => { const d = day(s), f = (o) => d.toLocaleDateString('en-SG', o); return `${f({ weekday: 'short' })} ${f({ day: 'numeric' })} ${f({ month: 'short' })}`; };
const today = new Date(); today.setHours(0, 0, 0, 0);
/* base = days tapped; repeated weekly for `weeks`; skip = repeat days taken off one by one */
const base = new Set(), skip = new Set(), picked = new Set();
const wk = form.elements.weeks;
const weeks = () => Math.min(52, Math.max(1, Math.round(+wk.value) || 1));
const plus = (k, n) => { const d = day(k); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
function expand() {
  picked.clear();
  base.forEach((k) => { for (let i = 0; i < weeks(); i++) { const x = plus(k, 7 * i); if (i === 0 || !skip.has(x)) picked.add(x); } });
}
let view = new Date(today.getFullYear(), today.getMonth(), 1);

function draw() {
  title.textContent = view.toLocaleDateString('en-SG', { month: 'long', year: 'numeric' });
  box.querySelector('[data-mprev]').disabled = view <= new Date(today.getFullYear(), today.getMonth(), 1);
  const cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => Object.assign(document.createElement('span'), { className: 'datecal__wd', textContent: w }));
  const lead = (view.getDay() + 6) % 7, last = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  for (let i = 0; i < lead; i++) cells.push(document.createElement('span'));
  for (let n = 1; n <= last; n++) {
    const d = new Date(view.getFullYear(), view.getMonth(), n), k = iso(d);
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'datecal__d', textContent: n, disabled: d < today });
    b.dataset.day = k;
    b.setAttribute('aria-pressed', picked.has(k));
    b.setAttribute('aria-label', d.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' }));
    if (k === iso(today)) b.classList.add('is-today');
    cells.push(b);
  }
  grid.replaceChildren(...cells);
}

function sync() {
  expand();
  const all = [...picked].sort();
  field.value = all.map(short).join(', ');
  field.dataset.iso = all.join(',');
  clear.hidden = !all.length;
  list.replaceChildren(...all.map((k) => {
    const li = document.createElement('li');
    const x = Object.assign(document.createElement('button'), { type: 'button', className: 'datecal__x', textContent: '×' });
    x.dataset.drop = k;
    x.setAttribute('aria-label', `Remove ${short(k)}`);
    li.append(short(k), x);
    return li;
  }));
  field.dispatchEvent(new Event('input', { bubbles: true }));
  draw();
}


/* A tapped base day comes off with its repeats; a repeat day is skipped for that week only */
function toggle(k) {
  if (base.has(k)) { base.delete(k); for (let i = 1; i < 52; i++) skip.delete(plus(k, 7 * i)); return; }
  if (skip.has(k)) { skip.delete(k); return; }
  if (picked.has(k)) { skip.add(k); return; }
  base.add(k);
}

/* Weeks: − and + buttons, typing, or a quick pick */
const wkq = wk.closest('.q'), word = wkq.querySelector('[data-wkword]');
function setWeeks(n) {
  wk.value = Math.min(52, Math.max(1, n));
  word.textContent = +wk.value === 1 ? 'week' : 'weeks';
  wkq.querySelectorAll('[name=wq]').forEach((r) => { r.checked = +r.value === +wk.value; });
  wkq.querySelector('[data-wk="-1"]').disabled = +wk.value <= 1;
  wkq.querySelector('[data-wk="1"]').disabled = +wk.value >= 52;
  sync();
}
wkq.addEventListener('click', (e) => { const b = e.target.closest('[data-wk]'); if (b) setWeeks(weeks() + +b.dataset.wk); });
wkq.addEventListener('change', (e) => { if (e.target.name === 'wq') setWeeks(+e.target.value); if (e.target === wk) setWeeks(weeks()); });

/* Time: any start and end across the day, in 15-minute steps */
const tbox = form.querySelector('[data-time]'), from = tbox.querySelector('[data-from]'), to = tbox.querySelector('[data-to]');
const tfield = form.elements.time, tlen = tbox.querySelector('.tpick__len');
const clock = (m) => { const h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 || 12; return `${h12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
const opts = (sel, a, z, hint) => sel.replaceChildren(new Option(hint, ''), ...Array.from({ length: (z - a) / 15 + 1 }, (_, i) => new Option(a + i * 15 === 1440 ? '12 am (midnight)' : clock(a + i * 15), a + i * 15)));
opts(from, 0, 1425, 'Start');
function times() {
  const keep = to.value, a = from.value === '' ? null : +from.value;
  opts(to, a == null ? 15 : a + 15, 1440, 'End');
  if (keep && (a == null || +keep > a)) to.value = keep;
  const z = to.value === '' ? null : +to.value;
  if (a != null && z != null) {
    const len = z - a, h = Math.floor(len / 60), m = len % 60;
    tfield.value = `${clock(a)} to ${z === 1440 ? '12 am' : clock(z)}`;
    tlen.textContent = [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
  } else { tfield.value = ''; tlen.textContent = ''; }
  tfield.dispatchEvent(new Event('input', { bubbles: true }));
}
from.addEventListener('change', times); to.addEventListener('change', times);
from.value = ''; times();

box.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.day) { toggle(b.dataset.day); const k = b.dataset.day; sync(); grid.querySelector(`[data-day="${k}"]`)?.focus(); return; }
  if (b.dataset.drop) { toggle(b.dataset.drop); sync(); return; }
  if (b.hasAttribute('data-mprev')) { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); draw(); return; }
  if (b.hasAttribute('data-mnext')) { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); draw(); return; }
  if (b === clear) { base.clear(); skip.clear(); sync(); }
});

/* Arrow keys move a day or a week, like a paper calendar */
grid.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  const k = e.target.dataset?.day;
  if (!step || !k) return;
  e.preventDefault();
  const d = day(k); d.setDate(d.getDate() + step);
  if (d < today) return;
  if (d.getMonth() !== view.getMonth()) { view = new Date(d.getFullYear(), d.getMonth(), 1); draw(); }
  grid.querySelector(`[data-day="${iso(d)}"]`)?.focus();
});

/* Post: check every question, keep the role in this tab, then clear the form for the next one */
const err = (q, msg) => {
  let p = q.querySelector('.q__err');
  if (!msg) { p?.remove(); return; }
  if (!p) { p = Object.assign(document.createElement('p'), { className: 'q__err' }); q.append(p); }
  p.textContent = msg;
};
const answer = (q) => { const x = [...q.querySelectorAll('input')]; return /radio|checkbox/.test(x[0].type) ? x.find((i) => i.checked)?.value || '' : x[0].value.trim(); };
[form].forEach((f) => f.addEventListener('input', (e) => { const q = e.target.closest('.q'); if (q?.querySelector('.q__err') && answer(q)) err(q, ''); }));
/* In person asks for an address; online asks for the video call and an optional join link.
   Signed in for real, the link question stays hidden: the database has nowhere to keep it yet. */
const place = () => {
  const mode = form.querySelector('[name=mode]:checked').value;
  form.querySelectorAll('[data-when]').forEach((x) => { x.hidden = x.dataset.when !== mode || (!!window.orgLive && x.hasAttribute('data-demo')); if (x.hidden) err(x, ''); });
};
form.addEventListener('change', (e) => { if (e.target.name === 'mode') place(); });
/* Post a role in 3 short steps: What, When, Who and where. Each step is checked before the next. */
const psteps = [...form.querySelectorAll('.pstep')], pbars = [...form.querySelectorAll('.bars i')], pwhere = form.querySelector('[data-pwhere]');
const PNAMES = ['What', 'When', 'Who and where'];
let ps = 0;
function pstep(i, focus) {
  ps = i;
  psteps.forEach((s, n) => { s.hidden = n !== i; });
  pbars.forEach((b, n) => b.classList.toggle('is-on', n <= i));
  pwhere.textContent = `Step ${i + 1} of ${psteps.length}: ${PNAMES[i]}`;
  if (i === psteps.length - 1) { place(); psum(); }
  if (focus) { pwhere.setAttribute('tabindex', '-1'); pwhere.focus(); }
}
function psum() {
  const v = (n) => answer(form.querySelector(`[name=${n}]`).closest('.q'));
  const n = field.dataset.iso ? field.dataset.iso.split(',').length : 0;
  const rows = [['Role', v('title')], ['For', `${v('subject')}, ${v('clevel')}`], ['Dates', n === 1 ? field.value : `${n} dates, from ${field.value.split(', ')[0]}`], ['Time', tfield.value]];
  form.querySelector('[data-psum]').replaceChildren(...rows.map(([k, x]) => { const d = document.createElement('div'); d.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: x })); return d; }));
}
form.addEventListener('click', (e) => { if (e.target.closest('[data-pback]')) pstep(ps - 1, true); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const qs = [...psteps[ps].querySelectorAll('.q')].filter((q) => !q.hidden);
  const bad = qs.filter((q) => { const m = answer(q) ? (q.dataset.name === 'Join link' && !webLink(answer(q)) ? 'Paste the full link, starting with https://' : '') : q.dataset.need; err(q, m); return m; })[0];
  if (bad) return bad.querySelector('select, input:not([type=hidden]), button').focus();
  if (ps < psteps.length - 1) return pstep(ps + 1, true);
  const v = (n) => answer(form.querySelector(`[name=${n}]`).closest('.q')), live = window.orgLive;
  const online = v('mode') === 'Online', link = online && !live ? webLink(v('joinlink')) : '';
  const role = { title: v('title'), subject: v('subject'), kids: v('clevel'), time: tfield.value, need: v('need'), where: online ? onlineAt(v('platform')) : v('where'), link, weeks: weeks(), at: org() || 'Your organisation', dates: field.dataset.iso.split(','), start: +from.value, end: +to.value };
  const btn = form.querySelector('[type=submit]');
  if (live) {
    btn.disabled = true;
    const bad = await live.post(role);
    btn.disabled = false;
    if (bad) { err(form.querySelector('.step__nav'), bad); return btn.focus(); }
    err(form.querySelector('.step__nav'), '');
  } else {
  let all = [];
  try { all = JSON.parse(sessionStorage.getItem('posted') || '[]'); } catch { /* start fresh */ }
  all.push(role);
  try { sessionStorage.setItem('posted', JSON.stringify(all)); } catch { /* demo only */ }
  }
  document.dispatchEvent(new Event('role-posted'));
  form.reset(); base.clear(); skip.clear(); setWeeks(1); times(); err(field.closest('.q'), ''); pstep(0);
  tab('posted');
  const note = post.querySelector('[data-done]'); note.hidden = false;
  note.setAttribute('tabindex', '-1'); note.focus();
});

draw();
