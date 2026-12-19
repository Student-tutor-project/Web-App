// Hours (organisations): every approved attendance record as a plain table, plus CSV downloads for Excel.
// Only approved sheets count. Absent shows as 0 hours. Never includes NRIC or phone numbers.
// Demo: reads this tab's attendance sheets (sessionStorage 'attendance'). Nothing is sent or saved.
import { hoursFor, length, teamOf } from './attendance.js';

/* ---- Columns: add, remove or reorder here. ----
   CSV_* = what goes in the downloaded file. SCREEN_* = the short table on the page (by key). */
const CSV_SESSIONS = [
  { key: 'student', head: 'Student name' },
  { key: 'school', head: 'School' },
  { key: 'level', head: 'Level' },
  { key: 'team', head: 'Team name' },
  { key: 'org', head: 'Organisation' },
  { key: 'role', head: 'Role' },
  { key: 'date', head: 'Session date' },
  { key: 'start', head: 'Start time' },
  { key: 'end', head: 'End time' },
  { key: 'status', head: 'Status' },
  { key: 'late', head: 'Minutes late', csv: (r) => r.late || '' },
  { key: 'hours', head: 'Hours approved' },
  { key: 'by', head: 'Approved by' },
  { key: 'on', head: 'Approved on' },
];
const CSV_TOTALS = [
  { key: 'student', head: 'Student name' },
  { key: 'school', head: 'School' },
  { key: 'level', head: 'Level' },
  { key: 'team', head: 'Team name' },
  { key: 'sessions', head: 'Sessions attended' },
  { key: 'absent', head: 'Sessions missed' },
  { key: 'hours', head: 'Total hours' },
];
const SCREEN_TOTALS = [
  { key: 'student', head: 'Student' },
  { key: 'school', head: 'School', show: (r) => [r.school, r.team && `Team: ${r.team}`].filter(Boolean).join('. ') },
  { key: 'sessions', head: 'Sessions', show: (r) => (r.absent ? `${r.sessions} (missed ${r.absent})` : String(r.sessions)) },
  { key: 'hours', head: 'Hours', show: (r) => hrs(r.hours) },
];
const SCREEN_SESSIONS = [
  { key: 'date', head: 'Date', show: (r) => nice(r.date) },
  { key: 'student', head: 'Student' },
  { key: 'role', head: 'Role', show: (r) => `${r.role}, ${r.start} to ${r.end}` },
  { key: 'status', head: 'Status', show: (r) => (r.late ? `Late, ${r.late} min` : r.status) },
  { key: 'hours', head: 'Hours', show: (r) => hrs(r.hours) },
];
// Demo stand-ins until real student profiles are read from the database.
const STUDENTS = {
  'Aisha T.': { school: 'Bedok View Secondary School', level: 'Secondary 3' },
  'Daniel L.': { school: 'Bedok View Secondary School', level: 'Secondary 3' },
  'Mei Ling C.': { school: 'Bedok View Secondary School', level: 'Secondary 3' },
  'Ryan P.': { school: 'Temasek Junior College', level: 'JC 1' },
};

const STATUS = { present: 'Present', late: 'Late', absent: 'Absent' };
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nice = (s) => day(s).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const round = (n) => Math.round(n * 100) / 100;
const hrs = (n) => `${round(n)} ${n === 1 ? 'hour' : 'hours'}`;
const read = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k) || d); } catch { return JSON.parse(d); } };

const pane = document.getElementById('pane-hours');
let sample = false;

// "9 am to 11:30 am" -> ["9:00 am", "11:30 am"]
function times(t = '') {
  const m = /(\d+)(?::(\d+))? (am|pm) to (\d+)(?::(\d+))? (am|pm)/.exec(t);
  return m ? [`${m[1]}:${m[2] || '00'} ${m[3]}`, `${m[4]}:${m[5] || '00'} ${m[6]}`] : [t, ''];
}

/* One row per student per approved session */
function records(att) {
  const posted = window.orgRoles || read('posted', '[]');
  const me = document.getElementById('name')?.value.trim() || '';
  const org = sessionStorage.getItem('org') || document.getElementById('centre')?.value.trim() || 'Your organisation';
  const out = [];
  Object.entries(att).forEach(([k, rec]) => {
    if (!rec.approved) return;
    const cut = k.lastIndexOf('|'), title = k.slice(0, cut), date = k.slice(cut + 1);
    const info = rec.info || posted.find((r) => r.title === title) || { title };
    const total = info.hours || length(info), [start, end] = times(info.time);
    const on = rec.at ? iso(new Date(rec.at)) : date;
    Object.entries(rec.rows || {}).forEach(([name, row]) => {
      const who = STUDENTS[name] || {};
      out.push({ student: name, school: who.school || '', level: who.level || '', team: teamOf(name), org: info.org || org,
        role: info.title || title, date, start, end, status: STATUS[row.s] || row.s, late: row.s === 'late' ? Number(row.min) || 0 : 0,
        hours: round(hoursFor(row, total)), by: rec.by || me || org, on });
    });
  });
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.role.localeCompare(b.role) || a.student.localeCompare(b.student));
}

/* One row per student: total hours and sessions */
function totals(rows) {
  const by = new Map();
  rows.forEach((r) => {
    const t = by.get(r.student) || { student: r.student, school: r.school, level: r.level, team: r.team, sessions: 0, absent: 0, hours: 0 };
    if (r.status === 'Absent') t.absent++; else t.sessions++;
    t.hours = round(t.hours + r.hours); by.set(r.student, t);
  });
  return [...by.values()].sort((a, b) => b.hours - a.hours || a.student.localeCompare(b.student));
}

/* CSV for Excel: UTF-8 BOM, every field quoted, CRLF lines, formulas defused */
function csv(cols, rows) {
  const q = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const use = cols;
  const val = (c, r) => (typeof c.csv === 'function' ? c.csv(r) : r[c.key]);
  return '\uFEFF' + [use.map((c) => q(c.head)), ...rows.map((r) => use.map((c) => q(val(c, r))))].map((l) => l.join(',')).join('\r\n') + '\r\n';
}
function save(name, text) {
  const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = (what) => {
  const org = (sessionStorage.getItem('org') || 'organisation').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'organisation';
  return `${org}-${what}-${iso(new Date())}.csv`;
};

function table(cols, rows, label) {
  const use = cols, wrap = el('div', 'hrs__scroll'), t = el('table', 'hrs__table');
  wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', label);
  const head = el('tr'); use.forEach((c) => { const th = el('th', '', c.head); th.scope = 'col'; head.append(th); });
  const body = el('tbody');
  rows.forEach((r) => {
    const tr = el('tr'); if (r.status === 'Absent') tr.className = 'is-absent';
    use.forEach((c, i) => { const v = c.show ? c.show(r) : String(r[c.key] ?? ''); const td = el(c.key === 'student' ? 'th' : 'td', c.key === 'hours' ? 'hrs__num' : '', v); if (c.key === 'student') td.scope = 'row'; else td.dataset.label = c.head; tr.append(td); });
    body.append(tr);
  });
  const thead = el('thead'); thead.append(head); t.append(thead, body);
  wrap.append(t); return wrap;
}

// Demo only: a filled-in example so the table can be seen before any attendance is approved. Not saved.
function sampleData() {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return iso(x); };
  const info = { title: 'P5 Maths homework club', org: sessionStorage.getItem('org') || 'Bedok North Community Club', time: '3 pm to 5 pm', hours: 2 };
  const at = new Date().toISOString();
  return {
    [`${info.title}|${d(14)}`]: { approved: true, at, info, rows: { 'Aisha T.': { s: 'present' }, 'Daniel L.': { s: 'present' }, 'Mei Ling C.': { s: 'late', min: 15 }, 'Ryan P.': { s: 'present' } } },
    [`${info.title}|${d(7)}`]: { approved: true, at, info, rows: { 'Aisha T.': { s: 'present' }, 'Daniel L.': { s: 'absent' }, 'Mei Ling C.': { s: 'present' }, 'Ryan P.': { s: 'late', min: 30 } } },
  };
}

function render() {
  if (!pane) return;
  const att = sample ? sampleData() : read('attendance', '{}');
  const rows = records(att), sum = totals(rows);
  const parts = [el('p', 'hrs__lead', 'Hours from attendance you have approved. Absences show as 0 hours. Download a file to open in Excel or Google Sheets.')];
  if (!rows.length) {
    const none = el('div', 'post__empty');
    const show = Object.assign(el('button', 'btn btn--quiet', 'Show an example'), { type: 'button' });
    show.addEventListener('click', () => { sample = true; render(); pane.querySelector('h3')?.focus(); });
    none.append(el('p', '', 'No approved hours yet. Take attendance on the calendar, then approve it. The hours show here.'), show);
    parts.push(none);
  } else {
    const total = sum.reduce((n, r) => n + r.hours, 0);
    const dl = el('div', 'hrs__dl');
    const b1 = Object.assign(el('button', 'btn btn--primary', 'Download all sessions (CSV)'), { type: 'button' });
    const b2 = Object.assign(el('button', 'btn btn--quiet', 'Download totals per student (CSV)'), { type: 'button' });
    b1.addEventListener('click', () => save(fileName('hours-by-session'), csv(CSV_SESSIONS, rows)));
    b2.addEventListener('click', () => save(fileName('hours-per-student'), csv(CSV_TOTALS, sum)));
    dl.append(b1, b2);
    const h1 = Object.assign(el('h3', 'hrs__h', 'Totals per student'), { tabIndex: -1 });
    parts.push(el('p', 'hrs__big', `${hrs(round(total))} approved for ${sum.length} student${sum.length === 1 ? '' : 's'}`), dl,
      h1, table(SCREEN_TOTALS, sum, 'Totals per student'),
      el('h3', 'hrs__h', 'Every session'), table(SCREEN_SESSIONS, rows, 'Every session'),
      el('p', 'att__note', 'The downloads also have each student\'s level, your organisation, start and end times, and who approved each session and when. No NRIC or phone numbers.'));
    if (sample) parts.push(el('p', 'demo-note', 'Example data, so you can see the layout. Approve attendance on the calendar to see your own.'));
  }
  pane.replaceChildren(...parts);
}

// Redraw when the tab opens, and after any attendance sheet closes (approved or changed).
document.querySelector('[data-tab=hours]')?.addEventListener('click', render);
document.addEventListener('close', (e) => { if (e.target.matches?.('dialog.att')) { sample = false; render(); } }, true);
document.addEventListener('role-posted', render);
render();
