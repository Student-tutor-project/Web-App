// Student portfolio: hours the organisation approved, who the student served, optional reflection and testimonial.
// Absences never show. Demo: data comes from this tab's attendance sheets.
import { hoursFor, testimonials } from './attendance.js';
const ME = 'Aisha T.'; // demo student: the first sample volunteer
const $ = (s) => document.querySelector(s);
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const read = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k) || d); } catch { return JSON.parse(d); } };
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => day(s).toLocaleDateString('en-SG', o);
const hrs = (n) => `${String(Math.round(n * 100) / 100).replace(/\.0+$/, '')} ${n === 1 ? 'hour' : 'hours'}`;

const params = new URLSearchParams(location.search), code = sessionStorage.getItem('pfshare');
const shared = !!params.get('share') && params.get('share') === code; // someone opening the link
// Profile picture: optional, resized in the browser, kept in this tab. Off the shared link unless the student ticks the box.
const pic = { get: () => sessionStorage.getItem('pfpic') || '', show: () => sessionStorage.getItem('pfpicshow') === '1' };
// What the student chose to show: name, a line about them, avatar colour, goal. Hours stay tied to the attendance name (ME).
const COLS = [['Teal', '#0b7f74'], ['Navy', '#1f3a5f'], ['Green', '#4d7c0f'], ['Coral', '#b8492f'], ['Grey', '#475569']];
const prof = () => ({ name: ME, about: '', col: 0, goal: 0, ...read('pfme', '{}') });
const face = (box, src, name, col) => {
  const img = box.querySelector('img'), init = box.querySelector('span');
  img.hidden = !src; if (src) img.src = src; else img.removeAttribute('src');
  init.hidden = !!src; init.textContent = ([...name.trim()][0] || '?').toUpperCase();
  box.style.background = (COLS[col] || COLS[0])[1];
};
function paintMe(viewOnly) {
  const p = prof();
  face($('[data-pic]'), !viewOnly || pic.show() ? pic.get() : '', p.name, p.col);
  $('[data-name]').textContent = p.name;
  $('[data-about]').textContent = p.about; $('[data-about]').hidden = !p.about;
  $('[data-rec]').textContent = `Attendance recorded as ${ME}`; $('[data-rec]').hidden = p.name === ME;
  $('[data-editme]').hidden = viewOnly;
  $('[data-title]').textContent = viewOnly ? `${p.name}'s portfolio` : 'My portfolio';
}
const closed = !!params.get('share') && !shared;
// Demo: a deleted account is a flag in this tab. Real version deletes the student's account and hours in the database.
const gone = sessionStorage.getItem('pfdeleted') === '1';
let mine = { roles: [], total: 0 }; // what the student would lose, filled by render()
if (closed) { $('[data-sub]').textContent = 'This link is turned off or has expired.'; $('[data-demo]').hidden = true; }

function render() {
  // Approved sessions only, present or late (hours above 0). Grouped by role.
  const att = read('attendance', '{}'), tms = testimonials(), refl = read('reflections', '{}');
  const roles = new Map();
  Object.entries(att).forEach(([k, rec]) => {
    const date = k.split('|')[1], row = rec.rows?.[ME], i = rec.info;
    if (!rec.approved || !i || !row) return;
    const h = hoursFor(row, i.hours);
    if (h <= 0) return;
    const r = roles.get(i.title) || { ...i, dates: [], log: [], hours: 0 };
    r.dates.push(date); r.log.push([date, h]); r.hours += h; roles.set(i.title, r);
  });

  const list = $('[data-list]');
  let total = 0, sessions = 0;
  [...roles.values()].sort((a, b) => b.dates.at(-1).localeCompare(a.dates.at(-1))).forEach((r) => {
    r.dates.sort(); total += r.hours; sessions += r.dates.length;
    const weeks = Math.floor((day(r.dates.at(-1)) - day(r.dates[0])) / 6048e5) + 1;
    const li = el('li', 'pf__role');
    li.append(el('p', 'pf__org', r.org), el('h2', '', r.title));
    li.append(el('p', 'pf__who', `Who it helps: ${[r.kids, r.subject].filter(Boolean).join(', ')}`));
    const when = r.dates.length > 1 ? `${fmt(r.dates[0], { day: 'numeric', month: 'short' })} to ${fmt(r.dates.at(-1))}` : fmt(r.dates[0]);
    const facts = el('p', 'pf__facts');
    facts.append(el('strong', '', hrs(r.hours)), ` across ${r.dates.length} session${r.dates.length > 1 ? 's' : ''}, ${when}`);
    if (weeks >= 2) facts.append(el('span', 'pf__weeks', `Volunteered for ${weeks} weeks`));
    li.append(facts);
    const tm = tms[`${r.title}|${ME}`];
    if (tm) { const q = el('blockquote', 'pf__quote', tm); q.append(el('cite', '', `${r.org}`)); li.append(q); }
    if (shared) { if (refl[r.title]) li.append(el('p', 'pf__refl', refl[r.title])); }
    else {
      const l = el('label', 'pf__edit'), t = Object.assign(document.createElement('textarea'), { rows: 3, maxLength: 600, value: refl[r.title] || '', placeholder: 'What did you learn? (optional)' });
      l.append('Your reflection', t); li.append(l);
      const pr = el('p', 'pf__print', refl[r.title] || ''); li.append(pr);
      t.addEventListener('input', () => { pr.textContent = t.value.trim(); const n = read('reflections', '{}'); if (t.value.trim()) n[r.title] = t.value.trim(); else delete n[r.title]; try { sessionStorage.setItem('reflections', JSON.stringify(n)); } catch { /* demo only */ } });
    }
    list.append(li);
  });

  mine = { roles: [...roles.values()], total };
  const sum = $('[data-sum]');
  if (roles.size) {
    sum.hidden = false;
    [[hrs(total), 'approved'], [String(roles.size), roles.size === 1 ? 'role' : 'roles'], [String(sessions), sessions === 1 ? 'session' : 'sessions']].forEach(([a, b]) => {
      const d = el('div'); d.append(el('strong', '', a), el('span', '', b)); sum.append(d);
    });
  } else $('[data-empty]').hidden = false;
  if (roles.size) stats();
  if (shared) { $('[data-demo]').hidden = true; $('[data-sub]').textContent = 'Hours approved by organisations, and who they served.'; }
  else if (roles.size) {
    $('[data-tools]').hidden = false;
    const link = $('[data-link]'), url = $('[data-url]'), show = () => { url.value = `${location.origin}${location.pathname}?share=${sessionStorage.getItem('pfshare')}`; link.hidden = false; };
    if (code) show();
    $('[data-print]').addEventListener('click', () => window.print());
    $('[data-share]').addEventListener('click', () => { if (!sessionStorage.getItem('pfshare')) sessionStorage.setItem('pfshare', Math.random().toString(36).slice(2, 10)); show(); url.focus(); url.select(); });
    $('[data-off]').addEventListener('click', () => { sessionStorage.removeItem('pfshare'); link.hidden = true; });
  }
}
// Hours by week, goal and subjects, from the same approved sessions as the list.
function stats() {
  $('[data-stats]').hidden = false;
  const monday = (d) => { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() - (m.getDay() + 6) % 7); return m; };
  const now = monday(new Date()), weeks = Array.from({ length: 8 }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - 7 * (7 - i)); return { d, h: 0 }; });
  const subj = new Map(), active = new Set();
  mine.roles.forEach((r) => {
    const name = r.subject || 'Other';
    subj.set(name, (subj.get(name) || 0) + r.hours);
    r.log.forEach(([date, h]) => {
      const m = monday(day(date)), w = weeks.find((x) => x.d.getTime() === m.getTime());
      active.add(m.getTime()); if (w) w.h += h;
    });
  });
  // A quiet current week does not break the run: it isn't over yet
  let run = 0; const at = new Date(now);
  if (!active.has(at.getTime())) at.setDate(at.getDate() - 7);
  while (active.has(at.getTime())) { run += 1; at.setDate(at.getDate() - 7); }
  $('[data-streak]').textContent = run ? `${run} ${run === 1 ? 'week' : 'weeks'} in a row` : ''; $('[data-streak]').hidden = run < 2;
  const top = Math.max(1, ...weeks.map((w) => w.h)), num = (n) => hrs(n).split(' ')[0];
  $('[data-bars]').replaceChildren(...weeks.map((w, i) => {
    const li = el('li', w.h ? 'is-on' : ''), name = w.d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' });
    li.setAttribute('aria-label', `Week of ${name}: ${hrs(w.h)}`);
    const b = el('i'); b.style.height = w.h ? `calc((100% - 26px) * ${w.h / top})` : '';
    const box = el('span', 'pf__bar'); box.append(el('b', '', w.h ? num(w.h) : ''), b);
    li.append(box, el('small', '', i === 7 ? 'Now' : name)); return li;
  }));
  const most = Math.max(...subj.values());
  $('[data-subj]').replaceChildren(...[...subj].sort((a, b) => b[1] - a[1]).map(([n, h]) => {
    const li = el('li'), t = el('span', 'pf__track'), f = el('i'); f.style.width = `${h / most * 100}%`; t.append(f);
    li.append(el('span', '', n), el('strong', '', hrs(h)), t); return li;
  }));
  goal();
}
function goal() {
  const box = $('[data-goal]'), g = prof().goal; box.hidden = shared; box.replaceChildren();
  if (shared) return;
  if (!g) {
    const b = el('button', 'link-btn', 'Set a goal'); b.type = 'button'; b.addEventListener('click', () => openEdit('#me-goal'));
    box.append(el('p', '', 'Working towards a number of hours?'), b); return;
  }
  const left = g - mine.total, p = el('p'), bar = Object.assign(document.createElement('progress'), { max: g, value: Math.min(g, mine.total) });
  p.append(el('strong', '', `${hrs(mine.total).split(' ')[0]} of ${hrs(g)}`), el('span', '', left > 0 ? `${hrs(left)} to go` : 'Goal reached'));
  bar.setAttribute('aria-label', 'Progress to your VIA hours goal'); box.append(p, bar);
}
let openEdit = () => {};
if (gone && !params.get('share')) {
  ['[data-me]', '[data-list]', '[data-sub]'].forEach((s) => { $(s).hidden = true; });
  $('[data-gone]').hidden = false;
  $('[data-undo]').addEventListener('click', () => { sessionStorage.removeItem('pfdeleted'); location.reload(); });
} else {
if (!closed) render();
if (!closed && !shared) deleteFlow();
if (!closed) {
  paintMe(shared);
  if (!shared) editFlow();
}
}

// Edit profile: nothing changes until Save.
function editFlow() {
  const dlg = $('[data-edlg]'), form = $('[data-edform]'), name = $('#me-name'), about = $('#me-about'), aim = $('#me-goal'), cols = $('[data-cols]');
  let src = '', col = 0, round = 0; // round: ignore a picture that finishes loading after the editor is reopened
  const bad = (id, input, on) => { $(id).hidden = !on; input.setAttribute('aria-invalid', on); };
  const err = (m) => { const e = $('[data-picerr]'); e.textContent = m; e.hidden = !m; };
  const draw = () => {
    face($('[data-dpic]'), src, name.value || '?', col);
    $('[data-rm]').hidden = !src; $('[data-showwrap]').hidden = !src; cols.hidden = !!src;
    form.querySelector('.pf__choose span').textContent = src ? 'Change picture' : 'Choose a picture';
  };
  COLS.forEach(([n, c], i) => {
    const l = el('label'), r = Object.assign(document.createElement('input'), { type: 'radio', name: 'col', value: i }), dot = el('i');
    r.setAttribute('aria-label', n); dot.style.background = c; l.title = n; l.append(r, dot); cols.append(l);
    r.addEventListener('change', () => { col = i; draw(); });
  });
  openEdit = (focus) => {
    const p = prof(); round += 1;
    src = pic.get(); col = p.col; name.value = p.name; about.value = p.about; aim.value = p.goal || ''; $('[data-show]').checked = pic.show();
    cols.querySelectorAll('input').forEach((r, i) => { r.checked = i === col; });
    err(''); bad('#me-nerr', name, false); bad('#me-gerr', aim, false); draw(); dlg.showModal();
    if (focus) $(focus).focus();
  };
  $('[data-editme]').addEventListener('click', () => openEdit());
  $('[data-ecancel]').addEventListener('click', () => dlg.close());
  name.addEventListener('input', () => { bad('#me-nerr', name, false); draw(); });
  aim.addEventListener('input', () => bad('#me-gerr', aim, false));
  $('[data-rm]').addEventListener('click', () => { src = ''; round += 1; draw(); });
  $('[data-file]').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = ''; err('');
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 5 * 1024 * 1024) return err('Use a JPG, PNG or WebP up to 5 MB.');
    const im = new Image(), u = URL.createObjectURL(f), mineNow = round;
    im.onload = () => {
      URL.revokeObjectURL(u); if (mineNow !== round) return;
      const n = 256, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), side = Math.min(im.width, im.height);
      g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
      g.drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, 0, 0, n, n);
      src = c.toDataURL('image/jpeg', 0.85); draw();
    };
    im.onerror = () => { URL.revokeObjectURL(u); err('That file could not be read as a picture.'); };
    im.src = u;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = name.value.trim().replace(/\s+/g, ' '), g = aim.value.trim() === '' && !aim.validity.badInput ? 0 : Number(aim.value);
    const gBad = aim.validity.badInput || (aim.value.trim() !== '' && (!Number.isInteger(g) || g < 1 || g > 500));
    bad('#me-nerr', name, !n); bad('#me-gerr', aim, gBad);
    if (!n) return name.focus();
    if (gBad) return aim.focus();
    try {
      if (src) { sessionStorage.setItem('pfpic', src); sessionStorage.setItem('pfpicshow', $('[data-show]').checked ? '1' : '0'); }
      else { sessionStorage.removeItem('pfpic'); sessionStorage.removeItem('pfpicshow'); }
      sessionStorage.setItem('pfme', JSON.stringify({ name: n, about: about.value.trim(), col, goal: g }));
    } catch { return err('That picture could not be saved.'); }
    paintMe(false); if (mine.roles.length) goal();
    dlg.close(); $('[data-editme]').focus();
  });
}

// Delete account: warn with the hours and roles they lose, offer print first, then type DELETE to enable the button.
function deleteFlow() {
  $('[data-delwrap]').hidden = false;
  const dlg = $('[data-dlg]'), type = $('[data-type]'), final = $('[data-final]'), lose = $('[data-lose]');
  const ready = () => { final.disabled = type.value.trim() !== 'DELETE'; };
  $('[data-del]').addEventListener('click', () => {
    lose.replaceChildren();
    $('[data-warn]').textContent = mine.total
      ? `You will lose ${hrs(mine.total).replace(/ (hours?)$/, ' approved VIA $1')} from ${mine.roles.length} ${mine.roles.length === 1 ? 'role' : 'roles'}. This cannot be undone.`
      : 'You have no approved VIA hours yet. Deleting cannot be undone.';
    mine.roles.forEach((r) => { const li = el('li'); li.append(el('span', '', `${r.title}, ${r.org}`), el('strong', '', hrs(r.hours))); lose.append(li); });
    lose.hidden = !mine.roles.length; $('.pf__save').hidden = !mine.roles.length;
    type.value = ''; ready(); dlg.showModal(); type.focus();
  });
  type.addEventListener('input', ready);
  $('[data-dcancel]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  $('[data-dprint]').addEventListener('click', () => {
    dlg.close();
    window.addEventListener('afterprint', () => { dlg.showModal(); type.focus(); }, { once: true });
    window.print();
  });
  final.addEventListener('click', () => {
    if (type.value.trim() !== 'DELETE') return;
    ['pfpic', 'pfpicshow', 'pfme', 'reflections', 'pfshare'].forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.setItem('pfdeleted', '1');
    location.reload();
  });
}
