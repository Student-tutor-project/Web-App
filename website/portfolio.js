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
function paintMe(viewOnly) {
  const img = $('[data-pic] img'), init = $('[data-init]'), src = pic.get(), visible = viewOnly ? (src && pic.show()) : src;
  img.hidden = !visible; if (visible) img.src = src; init.hidden = !!visible; init.textContent = ME[0];
  $('[data-name]').textContent = ME;
  if (viewOnly) { $('[data-edit-pic]').querySelectorAll('label,button,p.pf__fine').forEach((n) => { n.hidden = true; }); return; }
  $('[data-rm]').hidden = !src; $('[data-showwrap]').hidden = !src; $('[data-show]').checked = pic.show();
  $('.pf__choose span').textContent = src ? 'Change picture' : 'Add a profile picture';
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
    const r = roles.get(i.title) || { ...i, dates: [], hours: 0 };
    r.dates.push(date); r.hours += h; roles.set(i.title, r);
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
  $('[data-title]').textContent = shared ? `${ME}'s portfolio` : 'My portfolio';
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
if (gone && !params.get('share')) {
  ['[data-me]', '[data-list]', '[data-sub]'].forEach((s) => { $(s).hidden = true; });
  $('[data-gone]').hidden = false;
  $('[data-undo]').addEventListener('click', () => { sessionStorage.removeItem('pfdeleted'); location.reload(); });
} else {
if (!closed) render();
if (!closed && !shared) deleteFlow();
if (!closed) {
  paintMe(shared);
  const err = (m) => { const e = $('[data-picerr]'); e.textContent = m; e.hidden = !m; };
  $('[data-file]').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = ''; err('');
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 5 * 1024 * 1024) return err('Use a JPG, PNG or WebP up to 5 MB.');
    const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => {
      const n = 256, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), side = Math.min(im.width, im.height);
      g.drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, 0, 0, n, n); URL.revokeObjectURL(u);
      try { sessionStorage.setItem('pfpic', c.toDataURL('image/jpeg', 0.85)); } catch { return err('That picture could not be saved.'); }
      paintMe(false);
    };
    im.onerror = () => err('That file could not be read as a picture.');
    im.src = u;
  });
  $('[data-rm]').addEventListener('click', () => { sessionStorage.removeItem('pfpic'); sessionStorage.removeItem('pfpicshow'); paintMe(false); });
  $('[data-show]').addEventListener('change', (e) => { sessionStorage.setItem('pfpicshow', e.target.checked ? '1' : '0'); });
}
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
    ['pfpic', 'pfpicshow', 'reflections', 'pfshare'].forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.setItem('pfdeleted', '1');
    location.reload();
  });
}
