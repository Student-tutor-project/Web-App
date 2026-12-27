// Attendance: the organisation marks each accepted volunteer Present, Late or Absent from the calendar,
// then approves. Approved hours are what the student gets. Demo: kept in this browser tab only.
import { cantMake } from './absence.js';
const KEY = 'attendance', WINDOW_DAYS = 14;
// Demo roster until real accepted volunteers exist (the database has none yet).
const SAMPLE = ['Aisha T.', 'Daniel L.', 'Mei Ling C.', 'Ryan P.'];
// A team that applied together (apply as a group). Everyone else applied alone.
const TEAM = { name: '3E Service Learning', members: ['Aisha T.', 'Daniel L.', 'Mei Ling C.'] };
export const teamOf = (name) => (TEAM.members.includes(name) ? TEAM.name : '');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayIso = () => iso(new Date());
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (all) => { try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* demo only */ } };
const keyOf = (role, date) => `${role.title}|${date}`;

export const roster = (role) => SAMPLE.slice(0, Math.max(1, Math.min(SAMPLE.length, Number(role.need) || 1)));

// "9 am to 11:30 am" -> hours (2.5). Returns 0 if it can't be read.
export function length(role) {
  const m = /(\d+)(?::(\d+))? (am|pm) to (\d+)(?::(\d+))? (am|pm)/.exec(role.time || '');
  if (!m) return 0;
  const mins = (h, mm, ap) => ((+h % 12) + (ap === 'pm' ? 12 : 0)) * 60 + (+mm || 0);
  let span = mins(m[4], m[5], m[6]) - mins(m[1], m[2], m[3]);
  if (span <= 0) span += 24 * 60;
  return span / 60;
}
export const hoursFor = (row, total) => (row?.s === 'present' ? total : row?.s === 'late' ? Math.max(0, total - (Number(row.min) || 0) / 60) : 0);
const fmt = (h) => `${String(Math.round(h * 100) / 100).replace(/\.0+$/, '')} h`;

// 'future' | 'open' (to mark) | 'approved'
export function status(role, date) {
  const rec = read()[keyOf(role, date)];
  if (rec?.approved) return 'approved';
  return date > todayIso() ? 'future' : 'open';
}
const canEdit = (date) => (new Date() - day(date)) / 864e5 <= WINDOW_DAYS;

let dlg;
function dialog() {
  if (dlg) return dlg;
  dlg = el('dialog', 'apply att');
  dlg.setAttribute('aria-labelledby', 'att-h');
  document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

export function open(role, date, done = () => {}) {
  const total = length(role), people = roster(role), all = read(), k = keyOf(role, date);
  const rec = all[k] || { rows: {}, approved: false, log: [] };
  const locked = rec.approved; // approved sheets open read-only until "Change" is pressed
  let editing = !locked;
  const box = dialog(), form = el('form');
  form.noValidate = true; form.method = 'dialog';
  const when = day(date).toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' });
  form.append(el('p', 'apply__at', `${when}, ${role.time}`), Object.assign(el('h2', '', `Attendance: ${role.title}`), { id: 'att-h' }));
  const lead = el('p', 'att__lead');
  form.append(lead);

  const list = el('ul', 'att__list'), rows = {}, quick = {}, said = cantMake(role.title, date);
  let lastTeam = null;
  people.forEach((name, i) => {
    const team = teamOf(name);
    if (team && team !== lastTeam) {
      const th = el('li', 'att__team'), q = Object.assign(el('button', 'link-btn', 'Mark the whole team present'), { type: 'button' });
      th.append(el('strong', '', `Team: ${team}`), el('span', 'att__teamsub', `Applied together, ${people.filter((n) => teamOf(n) === team).length} members. Mark each person below.`), q);
      quick[team] = q; list.append(th);
    }
    lastTeam = team;
    if (!team && i > 0 && teamOf(people[i - 1])) list.append(el('li', 'att__team att__team--solo', 'Applied on their own'));
    // A student who said "Can't make it" starts as Absent; the organisation can still change it.
    const li = el('li', 'att__row'), cur = rec.rows[name] || (said[name] ? { s: 'absent' } : {});
    const pick = el('fieldset', 'att__pick');
    pick.append(Object.assign(el('legend', 'att__name', name)));
    [['present', 'Present'], ['late', 'Late'], ['absent', 'Absent']].forEach(([v, label]) => {
      const l = el('label', 'opt'), r = Object.assign(document.createElement('input'), { type: 'radio', name: `s${i}`, value: v, checked: cur.s === v });
      l.append(r, el('span', '', label)); pick.append(l);
    });
    const min = el('label', 'att__min'); min.append('Minutes late ', Object.assign(document.createElement('input'), { type: 'number', min: 1, max: Math.max(1, Math.round(total * 60) - 1), value: cur.min || '', inputMode: 'numeric' }));
    const hrs = el('p', 'att__hrs');
    li.append(pick, min, hrs);
    if (said[name]) li.append(el('p', 'att__cant', `Said they can't make it${said[name].why ? `: "${said[name].why}"` : '.'}`));
    list.append(li);
    rows[name] = { pick, min, hrs, radios: [...pick.querySelectorAll('input')], num: min.querySelector('input') };
  });
  Object.entries(quick).forEach(([team, q]) => q.addEventListener('click', () => { people.filter((n) => teamOf(n) === team).forEach((n) => { const r = rows[n].radios.find((x) => x.value === 'present'); r.checked = true; }); paint(); }));
  form.append(list, el('p', 'att__note', 'Demo: these are sample volunteers. Accepted students will appear here, and nothing is saved.'));

  const reason = el('label', 'att__reason'); reason.append('Why are you changing this?', Object.assign(document.createElement('textarea'), { rows: 2, maxLength: 200 }));
  const err = el('p', 'q__err'); err.hidden = true; err.setAttribute('role', 'alert');
  const nav = el('div', 'step__nav');
  const go = Object.assign(el('button', 'btn btn--primary', 'Approve attendance'), { type: 'submit' });
  const change = Object.assign(el('button', 'btn btn--primary', 'Change'), { type: 'button' });
  const close = Object.assign(el('button', 'btn btn--quiet', 'Close'), { type: 'button' });
  nav.append(go, change, close);
  form.append(reason, err, nav);
  const log = el('ul', 'att__log'); form.append(log);

  const value = (name) => { const r = rows[name], s = r.radios.find((x) => x.checked)?.value; return s ? { s, min: s === 'late' ? Number(r.num.value) || 0 : 0 } : null; };
  function paint() {
    let sum = 0, marked = 0;
    people.forEach((name) => {
      const r = rows[name], v = value(name);
      r.min.hidden = v?.s !== 'late';
      r.radios.forEach((x) => { x.disabled = !editing; }); r.num.disabled = !editing;
      if (v) { marked++; const h = hoursFor(v, total); sum += h; r.hrs.textContent = v.s === 'absent' ? 'No hours' : fmt(h); } else r.hrs.textContent = '';
    });
    Object.values(quick).forEach((q) => { q.hidden = !editing; });
    lead.textContent = locked && !editing
      ? `Approved. ${people.length} volunteers listed, ${fmt(sum)} issued in total.`
      : `Mark each accepted volunteer. A session is ${fmt(total)}. Hours go to the students once you approve.`;
    go.hidden = !editing; reason.hidden = !(locked && editing); nav.querySelector('button:nth-child(2)').hidden = editing || !canEdit(date);
    return marked;
  }
  change.addEventListener('click', () => { editing = true; paint(); err.hidden = true; });
  close.addEventListener('click', () => box.close());
  form.addEventListener('input', paint);
  log.replaceChildren(...(rec.log || []).map((l) => el('li', '', `${l.at}: ${l.why}`)));
  if (locked && !canEdit(date)) lead.after(el('p', 'att__note', `Locked. Records can be changed for ${WINDOW_DAYS} days after the session.`));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = (m) => { err.textContent = m; err.hidden = false; };
    const out = {};
    for (const name of people) {
      const v = value(name);
      if (!v) return bad(`Mark ${name} as Present, Late or Absent.`);
      if (v.s === 'late' && !(v.min >= 1 && v.min < total * 60)) return bad(`Enter how many minutes ${name} was late.`);
      out[name] = v;
    }
    const why = reason.querySelector('textarea').value.trim();
    if (locked && !why) return bad('Add a short reason for the change.');
    const next = { rows: out, approved: true, log: rec.log || [], at: new Date().toISOString(),
      info: { title: role.title, org: role.at || sessionStorage.getItem('org') || 'Your organisation', kids: role.kids, subject: role.subject, where: role.where, time: role.time, hours: total } };
    if (locked) next.log = [...next.log, { at: new Date().toLocaleDateString('en-SG', { day: 'numeric', month: 'short' }), why }];
    all[k] = next; write(all); box.close(); done();
  });

  box.replaceChildren(form); paint();
  box.showModal();
}

// Feedback: optional, given by the organisation after an approved session. No scores and nothing negative:
// up to 3 strengths per student per session, plus a few written lines (a testimonial) per role.
const TKEY = 'testimonials', SKEY = 'strengths', MAX = 3;
export const STRENGTHS = ['Patient', 'Well prepared', 'Explains clearly', 'Encouraging', 'Good listener', 'Works well in a team'];
const load = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || '{}'); } catch { return {}; } };
export const testimonials = () => load(TKEY);
export const strengths = () => load(SKEY); // "role|date|name" -> ['Patient', ...]
export function openFeedback(role, date) {
  const notes = testimonials(), picks = strengths(), rec = read()[keyOf(role, date)], box = dialog(), form = el('form');
  form.noValidate = true; form.method = 'dialog';
  form.append(el('p', 'apply__at', `${day(date).toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' })}, ${role.time}`),
    Object.assign(el('h2', '', `Feedback: ${role.title}`), { id: 'att-h' }),
    el('p', 'att__lead', `Optional. Pick up to ${MAX} strengths you saw in this session. They show on the student's portfolio.`));
  const list = el('ul', 'att__list'), boxes = {};
  // Only students who came: absences never reach the portfolio, and nor does feedback for them.
  roster(role).filter((name) => hoursFor(rec?.rows?.[name], length(role)) > 0).forEach((name) => {
    const li = el('li', 'att__row att__fb'), f = el('fieldset', 'att__pick'), had = picks[`${keyOf(role, date)}|${name}`] || [];
    f.append(el('legend', 'att__name', name));
    const ticks = STRENGTHS.map((s) => {
      const l = el('label', 'opt'), c = Object.assign(el('input'), { type: 'checkbox', value: s, checked: had.includes(s) });
      l.append(c, el('span', '', s)); f.append(l); return c;
    });
    const cap = () => { const full = ticks.filter((c) => c.checked).length >= MAX; ticks.forEach((c) => { c.disabled = full && !c.checked; }); };
    f.addEventListener('change', cap); cap();
    const l = el('label', 'att__reason'), t = Object.assign(document.createElement('textarea'), { rows: 2, maxLength: 400, value: notes[`${role.title}|${name}`] || '' });
    l.append(`A few lines about ${name} (optional)`, t); li.append(f, l); list.append(li); boxes[name] = { ticks, t };
  });
  const any = !!list.children.length;
  const nav = el('div', 'step__nav'), save = Object.assign(el('button', 'btn btn--primary', 'Save feedback'), { type: 'submit' }), close = Object.assign(el('button', 'btn btn--quiet', 'Close'), { type: 'button' });
  if (any) nav.append(save);
  nav.append(close); form.append(any ? list : el('p', 'att__note', 'No students attended this session.'), nav);
  close.addEventListener('click', () => box.close());
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = testimonials(), p = strengths();
    Object.entries(boxes).forEach(([name, { ticks, t }]) => {
      const v = t.value.trim(), k = `${role.title}|${name}`, sk = `${keyOf(role, date)}|${name}`, on = ticks.filter((c) => c.checked).map((c) => c.value);
      if (v) n[k] = v; else delete n[k];
      if (on.length) p[sk] = on; else delete p[sk];
    });
    try { sessionStorage.setItem(TKEY, JSON.stringify(n)); sessionStorage.setItem(SKEY, JSON.stringify(p)); } catch { /* demo only */ }
    box.close();
  });
  box.replaceChildren(form); box.showModal();
}
