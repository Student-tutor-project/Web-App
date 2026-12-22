// My roles: a card per role posted (right), and a month calendar of every date (left, in place of the intro).
// Reads the database roles when signed in (window.orgRoles), else this tab's demo roles.
import { open as openSheet, openTestimonials, status as attStatus } from './attendance.js';
import { cantMake } from './absence.js';
import { isOnline, webLink, badge, joinLink } from './online.js';
const box = document.querySelector('[data-orgcal]');
const grid = box.querySelector('.datecal__grid'), title = box.querySelector('.datecal__month'), out = box.querySelector('.orgcal__day');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = iso(new Date());
const pane = document.getElementById('pane-posted'), cards = pane.querySelector('.myrole-list'), empty = pane.querySelector('[data-empty]');
const counter = document.querySelector('[data-count]');
const short = (s) => day(s).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });
let byDay = new Map(), view = null, chosen = '';

/* One card per role: what, who for, when, where */
function list(all) {
  counter.textContent = all.length;
  empty.hidden = !!all.length;
  cards.replaceChildren(...all.map((r) => {
    const li = document.createElement('li'), up = r.dates.filter((k) => k >= today);
    const when = r.dates.length === 1 ? short(r.dates[0]) : `${r.dates.length} dates, ${short(r.dates[0])} to ${short(r.dates.at(-1))}`;
    const line = (t) => Object.assign(document.createElement('p'), { textContent: t });
    const go = Object.assign(document.createElement('button'), { type: 'button', className: 'link-btn', textContent: 'Show on calendar' });
    go.dataset.jump = up[0] || r.dates.at(-1);
    const h = Object.assign(document.createElement('h3'), { textContent: r.title });
    if (isOnline(r.where)) h.append(' ', badge());
    li.append(h,
      line(`${r.subject}, ${r.kids}. ${r.need} student${r.need === '1' ? '' : 's'} needed.`),
      line(`${when}, ${r.time}`), line(`Where: ${r.where}`),
      Object.assign(document.createElement('p'), { className: 'myrole__next', textContent: up.length ? `Next: ${short(up[0])}` : 'Finished' }), ...(webLink(r.link) ? [joinLink(r.link, r.title)] : []), go);
    return li;
  }));
}
cards.addEventListener('click', (e) => {
  const b = e.target.closest('[data-jump]');
  if (!b) return;
  chosen = b.dataset.jump; const d = day(chosen); view = new Date(d.getFullYear(), d.getMonth(), 1); draw();
  box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); grid.querySelector(`[data-day="${chosen}"]`).focus({ preventScroll: true });
});

function load() {
  let all = [];
  if (window.orgRoles) all = window.orgRoles; // signed in for real (org-live.js)
  else try { all = JSON.parse(sessionStorage.getItem('posted') || '[]'); } catch { /* nothing yet */ }
  list(all);
  byDay = new Map();
  all.forEach((r) => (r.dates || []).forEach((k) => { if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(r); }));
  const keys = [...byDay.keys()].sort();
  const next = keys.find((k) => k >= today) || keys.at(-1) || today;
  if (!chosen || !byDay.has(chosen)) chosen = next;
  const d = day(chosen); view = new Date(d.getFullYear(), d.getMonth(), 1);
  draw();
}

function draw() {
  title.textContent = view.toLocaleDateString('en-SG', { month: 'long', year: 'numeric' });
  const cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => Object.assign(document.createElement('span'), { className: 'datecal__wd', textContent: w }));
  const lead = (view.getDay() + 6) % 7, last = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  for (let i = 0; i < lead; i++) cells.push(document.createElement('span'));
  for (let n = 1; n <= last; n++) {
    const d = new Date(view.getFullYear(), view.getMonth(), n), k = iso(d), roles = byDay.get(k) || [];
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'datecal__d', textContent: n });
    b.dataset.day = k;
    if (roles.length) { b.classList.add('has-role'); if (roles.length > 1) b.append(Object.assign(document.createElement('span'), { className: 'orgcal__n', textContent: roles.length })); }
    if (roles.some((r) => attStatus(r, k) === 'open') && k <= today) b.classList.add('needs-att');
    else if (roles.length && roles.every((r) => attStatus(r, k) === 'approved')) b.classList.add('att-done');
    if (k === today) b.classList.add('is-today');
    b.setAttribute('aria-pressed', k === chosen);
    b.setAttribute('aria-label', `${d.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' })}, ${roles.length ? `${roles.length} role${roles.length > 1 ? 's' : ''}` : 'no roles'}${b.classList.contains('needs-att') ? ', attendance to mark' : b.classList.contains('att-done') ? ', attendance approved' : ''}`);
    cells.push(b);
  }
  grid.replaceChildren(...cells);
  show();
}

function show() {
  const roles = byDay.get(chosen) || [];
  const when = day(chosen).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });
  const head = Object.assign(document.createElement('p'), { className: 'orgcal__when', textContent: roles.length ? `${when}: ${roles.length} role${roles.length > 1 ? 's' : ''}` : (byDay.size ? `${when}: no roles` : 'No roles yet. Post one and its dates show here.') });
  const list = document.createElement('ul');
  roles.forEach((r) => {
    const li = document.createElement('li');
    const t = (c, x) => Object.assign(document.createElement('span'), { className: c, textContent: x });
    const name = Object.assign(document.createElement('strong'), { textContent: r.title });
    if (isOnline(r.where)) name.append(' ', badge());
    li.append(name, t('orgcal__meta', `${r.subject}, ${r.kids}`),
      t('orgcal__meta', r.time), t('orgcal__meta', `Where: ${r.where}`), t('orgcal__need', `${r.need} student${r.need === '1' ? '' : 's'} needed`));
    const out = Object.entries(cantMake(r.title, chosen));
    if (out.length) li.append(t('orgcal__cant', `Can't make it: ${out.map(([n, v]) => (v.why ? `${n} ("${v.why}")` : n)).join(', ')}. Mark them Absent.`));
    const st = attStatus(r, chosen);
    const att = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn--quiet btn--small orgcal__att', textContent: st === 'approved' ? 'Attendance approved. View' : 'Take attendance', disabled: st === 'future' });
    att.addEventListener('click', () => openSheet(r, chosen, draw));
    li.append(att);
    if (st === 'approved') { const tm = Object.assign(document.createElement('button'), { type: 'button', className: 'link-btn', textContent: 'Write testimonials (optional)' }); tm.addEventListener('click', () => openTestimonials(r)); li.append(tm); }
    if (st === 'future') li.append(t('orgcal__meta', 'Opens on the day'));
    list.append(li);
  });
  out.replaceChildren(head, ...(roles.length ? [list] : []));
}

grid.addEventListener('click', (e) => {
  const b = e.target.closest('[data-day]');
  if (!b) return;
  chosen = b.dataset.day; draw();
  grid.querySelector(`[data-day="${chosen}"]`).focus();
});
const move = (n) => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); draw(); };
box.querySelector('[data-oprev]').addEventListener('click', () => move(-1));
box.querySelector('[data-onext]').addEventListener('click', () => move(1));
document.addEventListener('role-posted', () => { chosen = ''; load(); });
load();
