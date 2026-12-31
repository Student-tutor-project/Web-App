// Paid online lessons: the requests, applicants and lessons shared by the parent page (parent.js) and the tutor page (lessons.js).
// Demo: everything stays in this browser tab. Nothing is sent, saved or charged.
import { contactProblem } from './chat-filter.js';
import { face, openProfile, rate, rateLine, stars } from './tutors.js?v=1';
const KEY = 'lessonreqs';
export const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
export const btn = (text, cls, fn) => { const b = Object.assign(el('button', cls, text), { type: 'button' }); b.addEventListener('click', () => fn(b)); return b; };
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fmt = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => day(s).toLocaleDateString('en-SG', o);
export const clock = (m) => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
export const money = (n) => `S$${n}`;
export const time = (r) => `${clock(r.start)} to ${clock(r.start + r.len)}`;
export const title = (r) => `${r.level} ${r.subject}`;
export const when = (r) => `${r.count > 1 ? `${day(r.date).toLocaleDateString('en-SG', { weekday: 'long' })}s` : fmt(r.date)}, ${time(r)}`;
export const span = (r) => (r.count > 1 ? `${r.count} lessons, from ${fmt(r.date, { day: 'numeric', month: 'short' })}` : 'One lesson');
export const plus = (s, n) => { const d = day(s); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
export const dates = (r) => Array.from({ length: r.count }, (_, i) => plus(r.date, 7 * i));
/** Starting point for pay: S$20 an hour for primary, S$30 for secondary. Parents can change it. */
export const suggest = (level, len) => Math.max(10, Math.round(((/^Primary/.test(level) ? 20 : 30) * len) / 60 / 5) * 5);

const soon = (weekday) => { const d = new Date(); d.setDate(d.getDate() + 7 + ((weekday - d.getDay() + 7) % 7)); return iso(d); };
const samples = () => [
  { level: 'Primary 5', subject: 'Maths', help: 'Stuck on fractions and problem sums. A bit shy at first.', date: soon(2), count: 10, start: 960, len: 60, pay: 20 },
  { level: 'Secondary 2', subject: 'Science', help: 'Needs someone to go through the practice papers slowly.', date: soon(6), count: 4, start: 600, len: 90, pay: 45 },
  { level: 'Primary 2', subject: 'English', help: 'Reading aloud and spelling.', date: soon(4), count: 10, start: 1020, len: 45, pay: 15 },
  { level: 'Secondary 4', subject: 'Additional Maths', help: 'One long session on differentiation before a test.', date: soon(0), count: 1, start: 840, len: 120, pay: 60 },
].map((r, i) => ({ id: `s${i}`, apps: [], chats: {}, ...r }));

export const load = () => { try { const all = JSON.parse(sessionStorage.getItem(KEY)); if (Array.isArray(all)) return all; } catch { /* start fresh */ } return samples(); };
export const save = (all) => { try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* demo only */ } };
export const change = (id, fn) => { const all = load(), r = all.find((x) => x.id === id); if (r) fn(r); save(all); return r; };

/** Demo: two sample tutors apply to every request made in this tab. */
export const applicants = () => [
  { name: 'Daniel', level: 'JC 1', minor: true, result: 'A1', note: 'I explain with drawings first, then we try questions together.' },
  { name: 'Mei Ling', level: 'University', minor: false, result: 'A2', note: "I'm free at this time and happy to go slowly." },
];

/** The parent picks one tutor. Every date becomes a lesson. */
export const choose = (id, i) => change(id, (r) => { r.tutor = r.apps[i]; r.lessons = dates(r).map((date) => ({ date, state: 'next' })); });
export const nextOf = (r) => r.lessons?.find((l) => l.state === 'next');
export const owed = (r) => (r.lessons || []).filter((l) => l.state === 'done').length * r.pay;
export const STATE = { done: 'To pay', paid: 'Paid', missed: 'Cancelled' };

/** Chats belong to a request and one tutor, so a parent can ask a question before choosing. They open on the Messages page. */
export const keyOf = (a) => (a.me ? 'me' : a.name);
export const chatOf = (r, key) => r.chats?.[key] || [];
export const post = (id, key, m) => change(id, (r) => { ((r.chats ||= {})[key] ||= []).push({ at: Date.now(), ...m }); });
export const born = (r) => { const t = +String(r.id).slice(1); return t > 1e12 ? t : new Date().setHours(8, 0, 0, 0) - 864e5; };
const seenKey = (key, side) => `${side}|${key}`;
export const markSeen = (id, key, side) => change(id, (r) => { (r.seen ||= {})[seenKey(key, side)] = chatOf(r, key).length; });
export const unread = (r, key, side) => chatOf(r, key).slice(r.seen?.[seenKey(key, side)] || 0).filter((m) => m.who !== side).length;
export const chatUrl = (r, key, side) => `./chat.html?${new URLSearchParams({ as: side, lesson: r.next || r.id, with: key })}`;
const go = (text, cls, href) => Object.assign(el('a', cls, text), { href });
export const at = (r, l) => l.start ?? r.start;
const spot = (r, l) => `${fmt(l.date)}, ${clock(at(r, l))}`;

/** A booked set of lessons, for either side: the next lesson, what's been taught and paid, the rating, messages and the rest. */
export function booking(r, who, redraw, again) {
  const parent = who === 'parent', key = keyOf(r.tutor), other = parent ? r.tutor.name : 'the parent';
  const card = el('article', 'les__card'), head = el('div', 'les__head'), info = el('div');
  const set = (l, state, more = {}) => { change(r.id, (x) => Object.assign(x.lessons.find((y) => y.date === l.date), { state, ...more })); redraw(); };
  const profile = () => openProfile(r.tutor, { r, acts: [[`Message ${r.tutor.name}`, 'btn btn--primary', () => { location.href = chatUrl(r, key, who); }]] });
  info.append(el('h3', '', title(r)), el('p', '', `${when(r)}, online`));
  head.append(info, el('p', 'les__pay', `${money(r.pay)} a lesson`)); card.append(head);
  if (parent) { const t = el('div', 'les__with'), n = el('div'); n.append(btn(r.tutor.name, 'link-btn les__name', profile), rateLine(r.tutor)); t.append(face(r.tutor.name), n); card.append(t); }
  const next = nextOf(r), left = r.lessons.filter((l) => l.state === 'next').length, list = el('ul', 'les__list'), taught = r.lessons.some((l) => l.state === 'done' || l.state === 'paid');
  if (!next) card.append(el('p', 'les__sub', r.ended ? 'These lessons were stopped.' : 'All lessons are finished.'));
  list.append(...[...(next ? [next] : []), ...r.lessons.filter((l) => l.state !== 'next').reverse()].map((l) => {
    const li = el('li', `is-${l.state}`), text = el('div'), acts = el('div', 'les__act');
    text.append(el('strong', '', l === next ? `Next: ${l.start == null ? fmt(l.date) : spot(r, l)}` : fmt(l.date)));
    if (l === next) {
      text.append(el('span', '', `The video link opens here 10 minutes before.${left > 1 ? ` ${left - 1} more after this.` : ''}`));
      acts.append(btn('Lesson done', 'btn btn--quiet btn--small', () => (parent ? set(l, 'done', r.tutor.me ? {} : { note: `Sample note: we worked through ${r.subject} questions step by step. Next time we start with a short recap.` }) : recap(r, l, (note) => set(l, 'done', { note })))),
        btn("Can't make it", 'link-btn', () => cant(r, l, who, redraw)));
    } else {
      if (l.note) text.append(el('span', 'les__note', l.note));
      acts.append(el('span', `su__pill su__pill--${{ paid: 'approved', done: 'pending' }[l.state] || 'no'}`, l.state === 'done' && !parent ? `${money(r.pay)} to come` : l.state === 'missed' ? STATE.missed : `${STATE[l.state]} ${money(r.pay)}`));
      if (l.state === 'done' && parent) acts.append(btn("I've paid", 'btn btn--primary btn--small', () => set(l, 'paid')));
    }
    li.append(text, acts); return li;
  }));
  card.append(list);
  if (r.review) {
    const v = el('div', 'les__rated'), t = el('p'); t.append(parent ? 'Your rating ' : 'The parent rated you ', stars(r.review.stars)); v.append(t);
    if (parent) v.append(btn('Change', 'link-btn', () => rate(r, () => redraw('Rating saved.')))); else if (r.review.text) v.append(el('p', 'les__note', r.review.text));
    card.append(v);
  }
  const foot = el('div', 'les__foot'), n = unread(r, key, who), more = el('details', 'les__more'), box = el('div');
  if (parent && taught && !r.review) foot.append(btn(`Rate ${r.tutor.name}`, `btn ${owed(r) ? 'btn--quiet' : 'btn--primary'} btn--small`, () => rate(r, () => redraw(`Thank you. Your rating is on ${r.tutor.name}'s profile.`))));
  if (parent && !next && again && !r.next) foot.append(btn(`Book ${r.tutor.name} again`, `btn ${taught && !r.review ? 'btn--quiet' : 'btn--primary'} btn--small`, () => again(r)));
  foot.append(go(n ? `Messages (${n} new)` : `Message ${other}`, 'btn btn--quiet btn--small', chatUrl(r, key, who)));
  if (next) box.append(btn('Add to my calendar', 'link-btn', () => calendar(r, who)));
  if (parent) box.append(btn('View profile', 'link-btn', profile));
  box.append(btn('Report a problem', 'link-btn', () => report(r)));
  if (next) box.append(btn('Stop lessons', 'link-btn', () => stop(r, who, key, other, redraw)));
  more.append(el('summary', '', 'More'), box); foot.append(more); card.append(foot); return card;
}

/** A small question with a heading and two answers. */
function confirmSheet(at_, head, text, yes, fn) {
  const d = sheet('talk', head), form = el('form'), nav = el('div', 'step__nav');
  nav.append(btn(yes, 'btn btn--primary', () => { d.close(); fn(); }), btn('Keep them', 'btn btn--quiet', () => d.close()));
  form.append(el('p', 'apply__at', at_), el('h2', '', head), el('p', 'talk__note', text), nav); d.append(form); d.showModal();
}
const stop = (r, who, key, other, redraw) => confirmSheet(title(r), 'Stop the rest of the lessons?', `Lessons you've had stay on your list. We'll tell ${other}.`, 'Stop lessons', () => {
  change(r.id, (x) => { x.lessons = x.lessons.filter((l) => l.state !== 'next'); x.ended = true; }); post(r.id, key, { sys: true, who, text: 'The rest of the lessons were stopped.' }); redraw('Lessons stopped.');
});

/** Can't make it: move the lesson first, cancel second. The other side sees it in Messages. */
function cant(r, l, who, redraw) {
  const d = sheet('talk', "Can't make it"), form = el('form'), pair = el('div', 'move'), err = el('p', 'q__err'), nav = el('div', 'step__nav'), key = keyOf(r.tutor), other = who === 'parent' ? r.tutor.name : 'the parent';
  const field = (id, text, x) => { const q = el('div', 'q'); x.id = id; q.append(Object.assign(el('label', 'q__l', text), { htmlFor: id }), x); return q; };
  const first = plus(iso(new Date()), 1), date = Object.assign(el('input'), { type: 'date', min: first, value: plus(l.date, 1) }), start = el('select');
  start.append(...times()); start.value = at(r, l);
  pair.append(field('mv-d', 'New day', date), field('mv-t', 'Start time', start)); err.hidden = true; err.setAttribute('role', 'alert'); form.noValidate = true;
  nav.append(Object.assign(el('button', 'btn btn--primary', 'Move lesson'), { type: 'submit' }), btn('Close', 'btn btn--quiet', () => d.close()));
  form.append(el('p', 'apply__at', `${title(r)}, ${spot(r, l)}`), el('h2', '', "Can't make it?"), el('p', 'talk__note', `Pick another time. We'll tell ${other}, who can say in Messages if it doesn't suit.`), pair, err, nav);
  const off = el('div', 'move__off'); off.append(el('p', 'talk__note', who === 'parent' ? "No other time works? You won't pay for a cancelled lesson." : "No other time works? You won't be paid, and it lowers your attendance rate."), btn('Cancel this lesson', 'link-btn', () => {
    change(r.id, (x) => Object.assign(x.lessons.find((y) => y.date === l.date), { state: 'missed', by: who })); post(r.id, key, { sys: true, who, text: `The lesson on ${spot(r, l)} was cancelled.` }); d.close(); redraw('Lesson cancelled.');
  })); form.append(off);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const to = date.value, bad = !to || to < first ? 'Choose a day after today.' : r.lessons.some((x) => x !== l && x.date === to && x.date !== l.date) ? 'There is already a lesson that day. Choose another.' : '';
    err.textContent = bad; err.hidden = !bad; if (bad) return date.focus();
    const moved = { date: to, start: +start.value };
    change(r.id, (x) => { Object.assign(x.lessons.find((y) => y.date === l.date), moved); x.lessons.sort((a, b) => a.date.localeCompare(b.date)); });
    post(r.id, key, { sys: true, who, text: `Lesson moved from ${spot(r, l)} to ${spot(r, moved)}.` }); d.close(); redraw(`Moved to ${spot(r, moved)}.`);
  });
  d.append(form); d.showModal(); date.focus();
}
export const times = () => Array.from({ length: 55 }, (_, i) => new Option(clock(480 + i * 15), 480 + i * 15));   // 8 am to 9.30 pm

/** The tutor's short note after a lesson, so the parent knows what was covered. */
function recap(r, l, done) {
  const d = sheet('talk', 'Lesson done'), form = el('form'), q = el('div', 'q'), t = Object.assign(el('textarea'), { id: 'rc-t', rows: 3, maxLength: 240, placeholder: 'Adding fractions. Next time: word problems.' }), err = el('p', 'q__err'), nav = el('div', 'step__nav');
  const lab = Object.assign(el('label', 'q__l', 'What did you cover? (optional)'), { htmlFor: 'rc-t' }); lab.append(el('small', '', 'The parent sees this')); err.hidden = true; err.setAttribute('role', 'alert'); form.noValidate = true;
  q.append(lab, t, err); nav.append(Object.assign(el('button', 'btn btn--primary', 'Mark as done'), { type: 'submit' }), btn('Close', 'btn btn--quiet', () => d.close()));
  form.append(el('p', 'apply__at', `${title(r)}, ${spot(r, l)}`), el('h2', '', 'Lesson done'), q, nav);
  form.addEventListener('submit', (e) => { e.preventDefault(); const bad = (contactProblem(t.value)?.message || '').replace('in chat', 'here'); err.textContent = bad; err.hidden = !bad; if (bad) return t.focus(); d.close(); done(t.value.trim()); });
  d.append(form); d.showModal(); t.focus();
}

/** A calendar file with every lesson still to come. Made in the browser. */
function calendar(r, who) {
  const p = (n) => String(n).padStart(2, '0'), stamp = (s, m) => `${s.replace(/-/g, '')}T${p(Math.floor(m / 60))}${p(m % 60)}00`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rung//Lessons//EN', ...r.lessons.filter((l) => l.state === 'next').flatMap((l) => ['BEGIN:VEVENT', `UID:${r.id}-${l.date}@rung`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART;TZID=Asia/Singapore:${stamp(l.date, at(r, l))}`, `DTEND;TZID=Asia/Singapore:${stamp(l.date, at(r, l) + r.len)}`, `SUMMARY:${title(r)} lesson${who === 'parent' ? ` with ${r.tutor.name}` : ''}`, 'LOCATION:Online\\, on Rung', 'END:VEVENT']), 'END:VCALENDAR'];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' })), a = Object.assign(el('a'), { href: url, download: 'rung-lessons.ics' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** One dialog, reused: a small form with a heading. */
export const sheet = (cls, label) => { const d = el('dialog', `apply ${cls}`); d.setAttribute('aria-label', label); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.addEventListener('close', () => d.remove()); document.body.append(d); return d; };
export function report(r) {
  const d = sheet('talk', 'Report a problem'), form = el('form'), q = el('div', 'q'), t = Object.assign(el('textarea'), { id: 'rep-t', rows: 4, maxLength: 1000 }), err = el('p', 'q__err'), nav = el('div', 'step__nav');
  const l = Object.assign(el('label', 'q__l', 'What happened?'), { htmlFor: 'rep-t' });
  form.noValidate = true; err.hidden = true; err.setAttribute('role', 'alert'); q.append(l, t, err);
  nav.append(Object.assign(el('button', 'btn btn--primary', 'Send report'), { type: 'submit' }), btn('Close', 'btn btn--quiet', () => d.close()));
  form.append(el('p', 'apply__at', title(r)), el('h2', '', 'Report a problem'), el('p', 'talk__note', 'Only our team reads this. If a child may be in danger, call 999 first.'), q, nav);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!t.value.trim()) { err.textContent = 'Tell us what happened.'; err.hidden = false; return t.focus(); }
    const h = Object.assign(el('h2', '', 'Thank you for telling us'), { tabIndex: -1 }), end = el('div', 'step__nav'); end.append(btn('Close', 'btn btn--primary', () => d.close()));
    form.replaceChildren(h, el('p', 'talk__note', 'This is a demo, so nothing was sent. For real, our team would read it and pause lessons if they need to.'), end); h.focus();
  });
  d.append(form); d.showModal(); t.focus();
}
