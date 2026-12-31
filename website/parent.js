// For parents: create an account, ask for an online tutor in three short steps, choose who, then run the lessons.
// Demo: everything stays in this tab (see tuition.js). No money moves and nothing is sent.
import { contactProblem } from './chat-filter.js';
import { el, btn, iso, day, fmt, clock, money, title, when, span, suggest, load, save, change, applicants, choose, nextOf, owed, booking, times, at as startOf, chatUrl, keyOf, unread } from './tuition.js?v=1';
import { face, openProfile, rateLine } from './tutors.js?v=1';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const signup = $('[data-signup]'), mine = $('[data-mine]'), ask = $('[data-ask]');

/* Shared answer checks */
const answer = (q) => { const f = $$('input,select,textarea', q); return /radio|checkbox/.test(f[0].type) ? f.find((x) => x.checked)?.value || '' : f[0].value.trim(); };
const mark = (q, msg) => {
  let p = $('.q__err', q);
  $$('input,select,textarea', q).forEach((x) => (msg ? x.setAttribute('aria-invalid', 'true') : x.removeAttribute('aria-invalid')));
  if (!msg) return p?.remove();
  if (!p) { p = el('p', 'q__err'); p.setAttribute('role', 'alert'); q.append(p); }
  p.textContent = msg;
};
const fault = (q) => {
  const v = answer(q), f = $('input:not([type=hidden]),select,textarea', q);
  if (!v) return q.dataset.need || '';
  if (f?.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter an email address like name@example.com.';
  if (f?.type === 'password' && v.length < f.minLength) return `Use at least ${f.minLength} characters.`;
  if (f?.name === 'pay' && !(Number.isInteger(+v) && +v >= 10 && +v <= 200)) return q.dataset.need;
  if (f?.name === 'help') return (contactProblem(v)?.message || '').replace('in chat', 'here');
  return '';
};
const check = (root) => {
  const bad = $$('.q', root).filter((q) => { const m = fault(q); mark(q, m); return m; })[0];
  bad?.querySelector('input:not([type=hidden]),select,textarea,button:not(:disabled)').focus();
  return !bad;
};
document.addEventListener('input', (e) => { const q = e.target.closest('.q'); if (q && $('.q__err', q)) mark(q, fault(q)); });

/* Signed in: requests on the right, the next lesson on the left */
function enter(name) {
  if (!verified()) return phone();
  signup.hidden = true; mine.hidden = false; $('.join').classList.add('is-mine'); $('[data-inbox]').hidden = false;
  $('[data-okphone]').hidden = false; $('[data-okphone]').textContent = `Phone confirmed, ending ${verified()}`;
  draw(); tab(reqs().length ? 'reqs' : 'ask'); scrollTo({ top: 0 });
  $('h2', mine).textContent = name ? `Hello, ${name}` : 'My lessons';
}
signup.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!check(signup)) return;
  const [a, b] = signup.elements.name.value.trim().split(/\s+/), name = (/^(mr|mrs|ms|miss|mdm|madam|dr)\.?$/i.test(a) && b ? `${a} ${b}` : a).slice(0, 40);
  try { sessionStorage.setItem('parent', name); } catch { /* demo only */ }
  signup.reset(); phone();
});

/* Phone check: a 6-digit code before the first request. Demo: the code is made here and shown on the page; nothing is texted.
   Only the last 4 digits are kept. A real version needs a paid text message service and must check the code on the server. */
const otp = $('[data-phone]'), num = $('[data-num]'), codePane = $('[data-codepane]'), again = $('[data-resend]');
const verified = () => { try { return sessionStorage.getItem('parentphone'); } catch { return ''; } };
const TRIES = 5, LIFE = 6e5;   // five wrong tries or ten minutes, then a new code
let code = null, clockId = 0;
const mobile = () => otp.elements.mobile.value.replace(/\D/g, '').replace(/^65(?=[89]\d{7}$)/, '');
function phone() {
  signup.hidden = true; mine.hidden = true; otp.hidden = false; num.hidden = false; codePane.hidden = true; scrollTo({ top: Math.max(0, otp.getBoundingClientRect().top + scrollY - 20) });
  $('h2', otp).focus({ preventScroll: true });
}
function text() {
  const n = mobile();
  code = { is: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'), left: TRIES, until: Date.now() + LIFE };
  $('[data-to]').textContent = `+65 ${n.slice(0, 4)} ${n.slice(4)}`; $('[data-shown]').textContent = `${code.is.slice(0, 3)} ${code.is.slice(3)}`;
  num.hidden = true; codePane.hidden = false; otp.elements.code.value = ''; mark(otp.elements.code.closest('.q'), ''); otp.elements.code.focus();
  let left = 30; clearInterval(clockId); again.disabled = true; again.textContent = `Send again in ${left}s`;
  clockId = setInterval(() => { left -= 1; again.disabled = left > 0; again.textContent = left > 0 ? `Send again in ${left}s` : 'Send a new code'; if (left <= 0) clearInterval(clockId); }, 1000);
}
again.addEventListener('click', text);
$('[data-renum]').addEventListener('click', () => { codePane.hidden = true; num.hidden = false; otp.elements.mobile.focus(); });
otp.addEventListener('submit', (e) => {
  e.preventDefault();
  if (codePane.hidden) {
    const q = otp.elements.mobile.closest('.q'), n = mobile(), bad = !n ? q.dataset.need : /^[89]\d{7}$/.test(n) ? '' : 'Enter an 8-digit Singapore mobile number that starts with 8 or 9.';
    mark(q, bad); return bad ? otp.elements.mobile.focus() : text();
  }
  const f = otp.elements.code, q = f.closest('.q'), got = f.value.replace(/\D/g, '');
  const dead = !code || code.left <= 0 || Date.now() > code.until;
  if (!dead && got.length === 6 && got !== code.is) code.left -= 1;
  const bad = got.length !== 6 ? q.dataset.need : dead ? 'That code has run out. Send a new one.' : got === code.is ? '' : code.left > 0 ? `That code isn't right. ${code.left} ${code.left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Send a new code.';
  mark(q, bad);
  if (bad) { if (dead || code.left <= 0) { clearInterval(clockId); again.disabled = false; again.textContent = 'Send a new code'; } return f.focus(); }
  clearInterval(clockId); code = null;
  try { sessionStorage.setItem('parentphone', mobile().slice(-4)); } catch { /* demo only */ }
  otp.reset(); otp.hidden = true; enter(sessionStorage.getItem('parent') || ''); $('h2', mine).focus({ preventScroll: true });
});
otp.elements.code.addEventListener('input', (e) => { e.stopPropagation(); mark(e.target.closest('.q'), ''); if (e.target.value.replace(/\D/g, '').length === 6) otp.requestSubmit(); });
otp.elements.mobile.addEventListener('input', (e) => { e.stopPropagation(); mark(e.target.closest('.q'), ''); });

/* Tabs: arrow keys move between them */
const tabs = $$('[role=tab]', mine), said = $('[data-say]');
function tab(name, focus) {
  tabs.forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    if (on && focus) t.focus();
  });
}
const say = (text) => { said.textContent = text; said.hidden = !text; };
mine.addEventListener('click', (e) => { const t = e.target.closest('[data-tab],[data-go]'); if (t) { say(''); tab(t.dataset.tab || t.dataset.go, true); } });
$('[role=tablist]', mine).addEventListener('keydown', (e) => {
  const i = tabs.indexOf(e.target), n = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (i < 0 || !n) return;
  e.preventDefault(); tab(tabs[(i + n + tabs.length) % tabs.length].dataset.tab, true);
});

/* One tap for the first day */
const cal = $('[data-cal]'), dateField = ask.elements.date;
const today = new Date(); today.setHours(0, 0, 0, 0);
let view = new Date(today.getFullYear(), today.getMonth(), 1);
function month() {
  const first = view <= new Date(today.getFullYear(), today.getMonth(), 1);
  const nav = (n, word, sign) => { const b = btn(sign, 'datecal__nav', () => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); month(); $(`[aria-label="${word}"]`, cal).focus(); }); b.setAttribute('aria-label', word); b.disabled = n < 0 && first; return b; };
  const head = el('div', 'datecal__head'), name = el('p', 'datecal__month', view.toLocaleDateString('en-SG', { month: 'long', year: 'numeric' })), grid = el('div', 'datecal__grid');
  name.setAttribute('aria-live', 'polite');
  head.append(nav(-1, 'Previous month', '‹'), name, nav(1, 'Next month', '›'));
  grid.append(...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => el('span', 'datecal__wd', w)), ...Array.from({ length: (view.getDay() + 6) % 7 }, () => el('span')));
  for (let n = 1, z = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate(); n <= z; n++) {
    const d = new Date(view.getFullYear(), view.getMonth(), n), k = iso(d), b = btn(n, 'datecal__d', () => { dateField.value = k; month(); $(`[data-day="${k}"]`, cal).focus(); dateField.dispatchEvent(new Event('input', { bubbles: true })); });
    b.dataset.day = k; b.disabled = d <= today; b.setAttribute('aria-pressed', dateField.value === k); b.setAttribute('aria-label', fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }));
    grid.append(b);
  }
  cal.replaceChildren(head, grid, ...(dateField.value ? [el('p', 'datecal__say', fmt(dateField.value, { weekday: 'long', day: 'numeric', month: 'long' }))] : []));
}
cal.addEventListener('keydown', (e) => {
  const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], k = e.target.dataset?.day;
  if (!n || !k) return;
  e.preventDefault();
  const d = day(k); d.setDate(d.getDate() + n);
  if (d <= today) return;
  if (d.getMonth() !== view.getMonth()) { view = new Date(d.getFullYear(), d.getMonth(), 1); month(); }
  $(`[data-day="${iso(d)}"]`, cal)?.focus();
});

/* The request: What, When, Pay */
const steps = $$('.pstep', ask), bars = $$('.bars i', ask), where = $('[data-where]'), NAMES = ['What', 'When', 'Pay'];
const f = ask.elements, picked = (n) => $(`[name=${n}]:checked`, ask);
let at = 0, touched = false;
f.start.replaceChildren(new Option('Choose a time', ''), ...times());
function step(i, focus) {
  at = i;
  steps.forEach((s, n) => { s.hidden = n !== i; }); bars.forEach((b, n) => b.classList.toggle('is-on', n <= i));
  where.textContent = `Step ${i + 1} of 3: ${NAMES[i]}`;
  if (i === 2) pay();
  if (focus) { where.focus({ preventScroll: true }); scrollTo({ top: Math.max(0, mine.getBoundingClientRect().top + scrollY - 20) }); }
}
const draft = () => ({ level: picked('level')?.value, subject: picked('subject')?.value, help: f.help.value.trim(), date: f.date.value, count: +picked('count')?.value, len: +picked('len')?.value, start: +f.start.value, pay: +f.pay.value });
function pay() {
  const r = draft(), fair = suggest(r.level, r.len);
  if (!touched) f.pay.value = r.pay = fair;
  $('[data-hint]').textContent = `We suggest ${money(fair)} for this lesson. You decide.`;
  total();
  $('[data-sum]').replaceChildren(...[['For', title(r)], ['When', when(r)], ['Lessons', span(r)], ['Where', 'Online']].map(([k, v]) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); return d; }));
}
const total = () => { const r = draft(); $('[data-total]').textContent = r.count > 1 && r.pay ? `${r.count} lessons come to ${money(r.pay * r.count)}. You pay after each one.` : 'You pay after the lesson.'; };
f.pay.addEventListener('input', () => { touched = true; total(); });
ask.addEventListener('click', (e) => {
  if (e.target.closest('[data-back]')) return step(at - 1, true);
  const b = e.target.closest('[data-pay]'); if (!b) return;
  touched = true; f.pay.value = Math.min(200, Math.max(10, (+f.pay.value || 0) + +b.dataset.pay)); f.pay.dispatchEvent(new Event('input', { bubbles: true }));
});
ask.addEventListener('change', (e) => {
  if (e.target.name === 'level') $$('[data-for]', ask).forEach((o) => { o.hidden = !o.dataset.for.includes(e.target.dataset.group); if (o.hidden) $('input', o).checked = false; });
  if (/^(level|len)$/.test(e.target.name)) touched = false;   // a new lesson length gets a new suggestion
});
ask.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!check(steps[at])) return;
  if (at < 2) return step(at + 1, true);
  const all = load();
  const asked = invite, r = { id: `m${Date.now()}`, mine: true, apps: asked ? [asked] : applicants(), chats: {}, ...draft() };
  if (asked) { const was = all.find((x) => x.id === from), key = keyOf(asked); if (was) { r.chats[key] = was.chats?.[key] || []; r.seen = was.seen; was.chats = {}; was.next = r.id; } }   // one chat with each tutor, carried on
  all.unshift(r); save(all);
  if (asked) choose(r.id, 0);   // demo: a tutor you've had before says yes straight away
  ask.reset(); f.date.value = ''; touched = false; month(); $$('[data-for]', ask).forEach((o) => { o.hidden = false; }); step(0); invited(null);
  draw(); tab('reqs'); say(asked ? `Booked with ${asked.name} again. In this demo, tutors say yes straight away.` : 'Request posted. In this demo, two sample tutors applied straight away.'); scrollTo({ top: 0 }); said.focus({ preventScroll: true });
});

/* Book again: the same request filled in, for the same tutor. Only the first day is left to choose. */
let invite = null, from = '';
const banner = $('[data-invite]');
function invited(a) { invite = a; banner.hidden = !a; $('p', banner).textContent = a ? `For ${a.name} only. Choose a new first day, then check the pay.` : ''; }
$('button', banner).addEventListener('click', () => { invited(null); ask.reset(); f.date.value = ''; month(); step(0, true); });
function repeat(r) {
  const tick = (n, v) => { const x = $(`[name=${n}][value="${v}"]`, ask); if (x) x.checked = true; };
  ask.reset(); tick('level', r.level); $(`[name=level]:checked`, ask).dispatchEvent(new Event('change', { bubbles: true })); tick('subject', r.subject); tick('count', r.count); tick('len', r.len);
  f.help.value = r.help || ''; f.start.value = r.start; f.pay.value = r.pay; touched = true; f.date.value = ''; month();
  const { note, ...a } = r.tutor; from = r.id; invited(a); say(''); tab('ask'); step(1, true);
}

/* My requests */
const reqs = () => load().filter((r) => r.mine);
function waiting(r) {
  const card = el('article', 'les__card'), head = el('div', 'les__head'), info = el('div');
  info.append(el('h3', '', title(r)), el('p', '', `${when(r)}. ${span(r)}`));
  head.append(info, el('p', 'les__pay', `${money(r.pay)} a lesson`));
  card.append(head);
  const list = el('ul', 'who');
  list.append(...r.apps.map((a, i) => {
    const li = el('li'), text = el('div'), acts = el('div', 'who__act'), tags = el('p', 'who__tags'), top = el('div', 'who__top'), names = el('div'), key = keyOf(a), n = unread(r, key, 'parent');
    const pick = () => { choose(r.id, i); draw(); say(`Booked with ${a.name}. Say hello and agree what to cover first.`); said.focus(); };
    const no = () => { change(r.id, (x) => x.apps.splice(i, 1)); draw(); say(`We've told ${a.name}.`); said.focus(); };
    const talk = () => { location.href = chatUrl(r, key, 'parent'); };
    names.append(el('h4', '', a.name), rateLine(a)); top.append(face(a.name), names); text.append(top);
    tags.append(...[a.level, a.result ? `${r.subject} ${a.result}` : '', a.minor ? 'Under 18, parent agreed' : ''].filter(Boolean).map((t) => el('span', '', t)));
    text.append(tags); if (a.note) text.append(el('p', 'who__note', a.note));
    acts.append(btn('View profile', 'btn btn--quiet btn--small', () => openProfile(a, { r, acts: [[`Choose ${a.name}`, 'btn btn--primary', pick], ['Message', 'btn btn--quiet', talk], ['No thanks', 'link-btn', no]] })),
      btn('Choose', 'btn btn--primary btn--small', pick), btn(n ? `Message (${n} new)` : 'Message', 'link-btn', talk));
    acts.children[1].setAttribute('aria-label', `Choose ${a.name}`); acts.firstChild.setAttribute('aria-label', `View ${a.name}'s profile`); acts.lastChild.setAttribute('aria-label', `Message ${a.name}`);
    li.append(text, acts); return li;
  }));
  card.append(el('p', 'les__sub', r.apps.length ? `${r.apps.length} ${r.apps.length === 1 ? 'tutor' : 'tutors'} applied. We've checked their report cards.` : 'Waiting for tutors to apply. We\'ll email you when someone does.'), list,
    btn('Cancel request', 'link-btn les__end', () => { if (confirm('Cancel this request? Tutors who applied will be told.')) { save(load().filter((x) => x.id !== r.id)); draw(); say('Request cancelled.'); said.focus(); } }));
  return card;
}
function draw() {
  const all = reqs();
  const fresh = all.reduce((n, r) => n + r.apps.reduce((m, a) => m + unread(r, keyOf(a), 'parent'), 0), 0); $('[data-inbox]').textContent = fresh ? `Messages (${fresh})` : 'Messages';
  $('[data-count]').textContent = all.length; $('[data-none]').hidden = !!all.length;
  $('[data-list]').replaceChildren(...all.map((r) => (r.tutor ? booking(r, 'parent', (msg) => { draw(); say(msg || ''); if (msg) said.focus(); }, repeat) : waiting(r))));
  const next = all.filter((r) => nextOf(r)).map((r) => ({ r, l: nextOf(r) })).sort((a, b) => a.l.date.localeCompare(b.l.date))[0], due = all.reduce((n, r) => n + owed(r), 0), box = $('[data-next]');
  if (next) {
    const row = el('div', 'up-next__row'), tile = el('p', 'tile'), t = el('div');
    tile.append(el('small', '', fmt(next.l.date, { weekday: 'short' })), fmt(next.l.date, { day: 'numeric', month: 'short' }));
    t.append(el('strong', '', title(next.r)), el('span', '', `${clock(startOf(next.r, next.l))}, online with ${next.r.tutor.name}`)); row.append(tile, t); box.replaceChildren(row);
  } else box.replaceChildren(el('p', 'up-next__none', all.length ? 'Choose a tutor and your next lesson shows here.' : 'Ask for a tutor and your next lesson shows here.'));
  if (due) box.append(el('p', 'up-next__due', `${money(due)} to pay`));
}
addEventListener('pageshow', (e) => { if (e.persisted) draw(); });

month();
let known = null;
try { known = sessionStorage.getItem('parent'); } catch { /* sign up */ }
if (known) { enter(known); if (location.hash === '#ask') tab('ask'); }
