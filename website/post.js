// After approval, an organisation posts roles, tapping every date in a calendar. Demo only: kept in this tab, never sent.
const apply = document.querySelector('form.join__form'), done = document.querySelector('.join__done');
const post = document.querySelector('.post'), form = post.querySelector('form');
done.querySelector('[data-approve]').addEventListener('click', () => {
  done.hidden = true; post.hidden = false;
  post.querySelector('[data-org]').textContent = `Approved: ${apply.elements.centre.value.trim()}`;
  const logo = apply.querySelector('[data-up=logo] img'), mine = post.querySelector('[data-orglogo]');
  mine.hidden = !logo; if (logo) mine.src = logo.src;
  scrollTo({ top: 0 }); post.querySelector('h2').focus();
});
const box = form.querySelector('[data-cal]');
const q = box.closest('.q'), field = q.querySelector('[name=dates]');
const grid = box.querySelector('.datecal__grid'), title = box.querySelector('.datecal__month');
const weekly = box.querySelector('[data-weekly]'), clear = box.querySelector('[data-clear]'), list = box.querySelector('.datecal__picked');

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const short = (s) => { const d = day(s), f = (o) => d.toLocaleDateString('en-SG', o); return `${f({ weekday: 'short' })} ${f({ day: 'numeric' })} ${f({ month: 'short' })}`; };
const today = new Date(); today.setHours(0, 0, 0, 0);
const picked = new Set();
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
  const all = [...picked].sort();
  field.value = all.map(short).join(', ');
  field.dataset.iso = all.join(',');
  weekly.hidden = all.length !== 1;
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

box.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.day) { picked.has(b.dataset.day) ? picked.delete(b.dataset.day) : picked.add(b.dataset.day); const k = b.dataset.day; sync(); grid.querySelector(`[data-day="${k}"]`)?.focus(); return; }
  if (b.dataset.drop) { picked.delete(b.dataset.drop); sync(); return; }
  if (b.hasAttribute('data-mprev')) { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); draw(); return; }
  if (b.hasAttribute('data-mnext')) { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); draw(); return; }
  if (b === weekly) { const d = day([...picked][0]); for (let i = 1; i < 10; i++) picked.add(iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * i))); sync(); return; }
  if (b === clear) { picked.clear(); sync(); }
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
form.addEventListener('input', (e) => { const q = e.target.closest('.q'); if (q?.querySelector('.q__err') && answer(q)) err(q, ''); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const qs = [...form.querySelectorAll('.q')];
  const bad = qs.filter((q) => { const m = answer(q) ? '' : q.dataset.need; err(q, m); return m; })[0];
  if (bad) return bad.querySelector('input:not([type=hidden]), button').focus();
  const v = (n) => answer(form.querySelector(`[name=${n}]`).closest('.q'));
  const role = { title: v('title'), subject: v('subject'), kids: v('clevel'), time: v('time'), need: v('need'), at: apply.elements.centre.value.trim(), dates: field.dataset.iso.split(',') };
  let all = [];
  try { all = JSON.parse(sessionStorage.getItem('posted') || '[]'); } catch { /* start fresh */ }
  all.push(role);
  try { sessionStorage.setItem('posted', JSON.stringify(all)); } catch { /* demo only */ }
  const mine = post.querySelector('.post__mine'), li = document.createElement('li');
  li.append(Object.assign(document.createElement('strong'), { textContent: role.title }), ` ${role.dates.length === 1 ? short(role.dates[0]) : `${role.dates.length} dates, ${short(role.dates[0])} to ${short(role.dates.at(-1))}`}, ${role.time}`);
  mine.append(li); mine.hidden = false;
  form.reset(); picked.clear(); sync(); err(field.closest('.q'), '');
  const note = post.querySelector('[data-done]'); note.hidden = false;
  note.setAttribute('tabindex', '-1'); note.focus();
});

draw();
