// VIA hours shared by the home page and the portfolio. Approved sessions only.
// Until an organisation approves attendance in this tab, the demo shows sample hours and says so.
import { hoursFor, strengths } from './attendance.js';
export const ME = 'Aisha T.'; // demo student: the first sample volunteer
export const read = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k) || d); } catch { return JSON.parse(d); } };
export const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const hrs = (n) => `${String(Math.round(n * 100) / 100).replace(/\.0+$/, '')} ${n === 1 ? 'hour' : 'hours'}`;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const monday = (d) => { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() - (m.getDay() + 6) % 7); return m; };

const sample = () => {
  const at = (weeks, weekday) => { const d = monday(new Date()); d.setDate(d.getDate() - 7 * weeks + weekday); return iso(d); };
  const maths = { title: 'Homework club helpers', org: 'Kampong Ubi Community Club', subject: 'Maths', kids: 'Primary 3 to 6', hours: 2 };
  const read2 = { title: 'Reading buddies', org: 'Bedok North Community Club', subject: 'English', kids: 'Primary 1 and 2', hours: 1.5 };
  const rec = (info, date) => [`${info.title}|${date}`, { approved: true, info, rows: { [ME]: { s: 'present' } } }];
  return Object.fromEntries([rec(maths, at(6, 2)), rec(read2, at(5, 5)), rec(maths, at(4, 2)), rec(maths, at(2, 2)), rec(maths, at(1, 2)), rec(read2, at(1, 5))]);
};

// Sample feedback, shown only beside the sample hours.
const SAMPLE_FB = [['Patient'], ['Encouraging', 'Patient'], ['Explains clearly', 'Patient'], ['Well prepared'], ['Patient', 'Explains clearly'], ['Encouraging']];

export function myHours() {
  const group = (att) => {
    const roles = new Map();
    Object.entries(att).forEach(([k, rec]) => {
      const date = k.slice(k.lastIndexOf('|') + 1), row = rec.rows?.[ME], i = rec.info;
      if (!rec.approved || !i || !row) return;
      const h = hoursFor(row, i.hours);
      if (h <= 0) return;
      const r = roles.get(i.title) || { ...i, dates: [], log: [], hours: 0 };
      r.dates.push(date); r.log.push([date, h]); r.hours += h; roles.set(i.title, r);
    });
    return [...roles.values()];
  };
  const own = group(read('attendance', '{}')), roles = own.length ? own : group(sample());
  const subjects = new Map();
  roles.forEach((r) => subjects.set(r.subject || 'Other', (subjects.get(r.subject || 'Other') || 0) + r.hours));
  // Strengths organisations picked, counted over approved sessions the student attended. Most often first.
  const all = strengths(), praise = new Map();
  const got = own.length ? roles.flatMap((r) => r.dates.map((d) => all[`${r.title}|${d}|${ME}`] || [])) : SAMPLE_FB;
  got.flat().forEach((s) => praise.set(s, (praise.get(s) || 0) + 1));
  return {
    praise: [...praise].sort((a, b) => b[1] - a[1]), sample: !own.length, roles, subjects: new Map([...subjects].sort((a, b) => b[1] - a[1])),
    total: roles.reduce((n, r) => n + r.hours, 0), sessions: roles.reduce((n, r) => n + r.dates.length, 0),
  };
}

// The stack: one book per approved session, newest on top. Thickness is hours, colour is the subject.
const COVERS = [['#0b5c55', '#fff'], ['#8fcabf', '#14213d'], ['#14213d', '#fff'], ['#3f9d91', '#14213d'], ['#c9dedb', '#14213d'], ['#4a5870', '#fff'], ['#a9c1d1', '#14213d']];
export const cover = (me, subject) => COVERS[Math.max(0, [...me.subjects.keys()].indexOf(subject)) % COVERS.length];
export const books = (me) => me.roles.flatMap((r) => r.log.map(([date, hours]) => ({ date, hours, title: r.title, subject: r.subject || 'Other', paint: cover(me, r.subject || 'Other') })))
  .sort((a, b) => b.date.localeCompare(a.date));
export const look = (b) => `--cover:${b.paint[0]};--on:${b.paint[1]};--h:${Math.min(4, Math.max(0.5, b.hours))}`;
