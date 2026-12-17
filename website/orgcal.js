// Organisations only: a month calendar of every role they've posted, so they can keep track. Demo: reads this tab's roles.
const box = document.querySelector('[data-orgcal]');
const grid = box.querySelector('.datecal__grid'), title = box.querySelector('.datecal__month'), out = box.querySelector('.orgcal__day');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = iso(new Date());
let byDay = new Map(), view = null, chosen = '';

function load() {
  let all = [];
  try { all = JSON.parse(sessionStorage.getItem('posted') || '[]'); } catch { /* nothing yet */ }
  byDay = new Map();
  all.forEach((r) => (r.dates || []).forEach((k) => { if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(r); }));
  box.hidden = !byDay.size;
  if (!byDay.size) return;
  const keys = [...byDay.keys()].sort();
  const next = keys.find((k) => k >= today) || keys.at(-1);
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
    if (roles.length) { b.classList.add('has-role'); b.append(Object.assign(document.createElement('span'), { className: 'orgcal__n', textContent: roles.length })); }
    if (k === today) b.classList.add('is-today');
    b.setAttribute('aria-pressed', k === chosen);
    b.setAttribute('aria-label', `${d.toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' })}, ${roles.length ? `${roles.length} role${roles.length > 1 ? 's' : ''}` : 'no roles'}`);
    cells.push(b);
  }
  grid.replaceChildren(...cells);
  show();
}

function show() {
  const roles = byDay.get(chosen) || [];
  const when = day(chosen).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });
  const head = Object.assign(document.createElement('p'), { className: 'orgcal__when', textContent: roles.length ? when : `${when}: no roles` });
  const list = document.createElement('ul');
  roles.forEach((r) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('strong'), { textContent: r.title }), `${r.time}, ${r.where}. ${r.need} student${r.need === '1' ? '' : 's'}.`);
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
