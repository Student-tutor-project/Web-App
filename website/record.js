// Printed record: what "Print or save as PDF" on My portfolio produces. Hidden on screen.
// A formal Record of Volunteer Service (VIA): approved hours only, no absences, no child names, no signature line
// (the organisation's approval is the sign-off). Built from the same data as the on-screen portfolio.
import { testimonials } from './attendance.js';
import { ME, read, day, hrs } from './via.js';

const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const fmt = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => day(s).toLocaleDateString('en-SG', o);
const num = (n) => String(Math.round(n * 100) / 100).replace(/\.0+$/, '');

// Reference number: stable for the same student and the same approved sessions, changes when a new session is approved.
function ref(name, roles) {
  const s = [name, ...roles.flatMap((r) => r.log.map(([d, h]) => `${r.title}|${d}|${h}`)).sort()].join(';');
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  const yr = roles.length ? Math.max(...roles.map((r) => Number(r.dates.at(-1).slice(0, 4)))) : new Date().getFullYear();
  return `RUNG-VIA-${yr}-${(h >>> 0).toString(36).toUpperCase().padStart(7, '0').slice(-7)}`;
}

export function renderRecord(box, { mine, prof, photo, shared }) {
  box.replaceChildren();
  if (!mine.roles.length) return;
  const roles = [...mine.roles].sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
  const tms = testimonials(), refl = read('reflections', '{}');
  const all = roles.flatMap((r) => r.dates).sort();
  const issued = new Date().toLocaleDateString('en-SG', { day: 'numeric', month: 'long', year: 'numeric' });
  const no = ref(ME, roles);

  if (mine.sample) box.append(el('p', 'rec__sample', 'Sample record. These are demo hours, not a valid record of service.'));

  // Letterhead
  const head = el('header', 'rec__head');
  const brand = el('div', 'rec__brand');
  brand.append(el('span', 'rec__mark', 'Rung'), el('span', 'rec__issuer', 'Student volunteering, Singapore'));
  const docmeta = el('dl', 'rec__docmeta');
  [['Reference no.', no], ['Date of issue', issued]].forEach(([k, v]) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); docmeta.append(d); });
  head.append(brand, docmeta);
  box.append(head);

  box.append(el('h1', 'rec__title', 'Record of Volunteer Service'), el('p', 'rec__subtitle', 'Values in Action (VIA)'));

  // Volunteer particulars
  const who = el('section', 'rec__who'); who.setAttribute('aria-label', 'Volunteer');
  const parts = el('dl', 'rec__parts');
  const rows = [['Name', prof.name], ...(shared ? [] : [['School', prof.school]]), ['Level', prof.level]]; // school stays off the shared link
  if (prof.name !== ME) rows.push(['Attendance name', ME]);
  rows.forEach(([k, v]) => { const d = el('div'); d.append(el('dt', '', k), el('dd', v ? '' : 'rec__blank', v || 'Not stated')); parts.append(d); });
  who.append(parts);
  if (photo) { const f = el('div', 'rec__photo'); const i = el('img'); i.src = photo; i.alt = ''; f.append(i); who.append(f); }
  box.append(who);

  box.append(el('p', 'rec__lead', `This is to record that the volunteer named above gave ${hrs(mine.total)} of service between ${fmt(all[0], { day: 'numeric', month: 'long', year: 'numeric' })} and ${fmt(all.at(-1), { day: 'numeric', month: 'long', year: 'numeric' })}, as approved by the organisations listed below.`));

  // Table of approved service
  const t = el('table', 'rec__table');
  t.append(el('caption', '', 'Schedule of approved service'));
  const th = el('thead'), hr = el('tr');
  ['No.', 'Organisation', 'Role and who it helped', 'Period of service', 'Hours approved'].forEach((h, i) => { const c = el('th', i === 4 ? 'rec__n' : '', h); c.scope = 'col'; hr.append(c); });
  th.append(hr); t.append(th);
  const tb = el('tbody');
  roles.forEach((r, i) => {
    const ds = [...r.dates].sort(), weeks = Math.floor((day(ds.at(-1)) - day(ds[0])) / 6048e5) + 1;
    const tr = el('tr');
    tr.append(el('td', 'rec__i', String(i + 1)));
    const org = el('th', 'rec__org', r.org); org.scope = 'row'; tr.append(org);
    const role = el('td'); role.append(el('span', 'rec__role', r.title), el('span', 'rec__sub', [r.kids, r.subject].filter(Boolean).join(', '))); tr.append(role);
    const when = el('td');
    when.append(el('span', '', ds.length > 1 ? `${fmt(ds[0])} to ${fmt(ds.at(-1))}` : fmt(ds[0])));
    when.append(el('span', 'rec__sub', `${ds.length} session${ds.length > 1 ? 's' : ''}${weeks >= 2 ? `, volunteered for ${weeks} weeks` : ''}`));
    tr.append(when);
    const h = el('td', 'rec__n'); h.append(el('span', '', num(r.hours)), el('span', 'rec__ok', 'Approved by the organisation')); tr.append(h);
    tb.append(tr);
  });
  t.append(tb);
  const tf = el('tfoot'), fr = el('tr'), lab = el('th', '', 'Total hours approved'); lab.colSpan = 4; lab.scope = 'row';
  fr.append(lab, el('td', 'rec__n', num(mine.total))); tf.append(fr); t.append(tf);
  box.append(t);

  // Testimonials and reflections, only where written
  const notes = roles.map((r, i) => ({ r, i, tm: tms[`${r.title}|${ME}`], rf: refl[r.title] })).filter((x) => x.tm || x.rf);
  if (notes.length || mine.praise.length) {
    const s = el('section', 'rec__notes');
    s.append(el('h2', '', 'Feedback and reflections'));
    if (mine.praise.length) s.append(el('p', 'rec__str', `Strengths noted by organisations: ${mine.praise.map(([n, c]) => `${n} (${c === 1 ? 'once' : `${c} times`})`).join(', ')}.`));
    notes.forEach(({ r, i, tm, rf }) => {
      const a = el('article', 'rec__note');
      a.append(el('h3', '', `${i + 1}. ${r.title}, ${r.org}`));
      if (tm) { const q = el('blockquote'); q.append(el('p', '', tm), el('cite', '', `Testimonial from ${r.org}`)); a.append(q); }
      if (rf) { const p = el('div', 'rec__refl'); p.append(el('p', 'rec__label', "Volunteer's reflection"), el('p', '', rf)); a.append(p); }
      s.append(a);
    });
    box.append(s);
  }

  // Verification
  const v = el('section', 'rec__verify');
  v.append(el('h2', '', 'Verification'));
  v.append(el('p', '', 'The hours in this record were verified through the Rung app. Each entry was approved by the organisation named, from its own attendance record of the sessions. Students cannot enter or change their hours.'));
  v.append(el('p', '', "Only sessions the volunteer attended are listed; absences are not shown. The names of the children helped are never recorded. This record carries no signature: the organisation's approval of each session is its sign-off."));
  box.append(v);
  if (shared) box.append(el('p', 'rec__fine', 'Printed from a shared link.'));
}
