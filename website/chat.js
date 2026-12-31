// Messages demo. Chats live in this tab only; nothing is sent or saved.
// Rules shown here match the real chat design: logged-in only, no strangers, a centre chat always
// includes every staff member, one-to-one chats only within an age band, groups need 3+, no contact details.
import { contactProblem } from './chat-filter.js';
import { title, when, money, load, choose, keyOf, chatOf, post, born, markSeen, unread, nextOf, fmt, clock, at } from './tuition.js?v=1';
import { openProfile } from './tutors.js?v=1';
import { forms, formOf, setPerson, sendForm, startOver, fileProblem } from './consent.js';

const STAFF = [['Mrs Tan', 'Centre manager'], ['Mr Lim', 'Programme officer'], ['Ms Devi', 'Volunteer coordinator']];
const PEOPLE = { Aisha: 'minor', Ben: 'minor', Chloe: 'minor', Marcus: 'adult', Priya: 'adult' };
const CENTRE = 'Kampong Ubi Community Club';
const DAY = 864e5;
const links = {};   // code -> { chat | sample, on, expires }
links.KTR482 = { sample: { title: '3E Service Learning', members: ['Aisha', 'Ben'], band: 'minor', staff: false }, on: true, expires: Date.now() + 7 * DAY };
const bandOf = (p) => (p === 'me' ? band : PEOPLE[p]);
const isStaff = (m) => STAFF.some((s) => s[0] === m);
const volunteers = (c) => 1 + c.members.filter((m) => !isStaff(m)).length;
const need = (c) => (c.kind === 'direct' ? 2 : c.kind === 'group' ? 3 : 1);
const linkUrl = (code) => new URL(`?join=${code}`, location.href).href;
function newLink(c) { if (c.link) delete links[c.link]; const code = rand(); links[code] = { chat: c, on: true, expires: Date.now() + 7 * DAY }; c.link = code; return code; }

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const rand = () => Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('');
const ago = (days, h = 9, m = 0) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(h, m, 0, 0); return d; };
const hhmm = (d) => d.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' });
const dayKey = (d) => d.toDateString();
const dayLabel = (d) => { const t = new Date(); if (dayKey(d) === dayKey(t)) return 'Today'; const y = new Date(); y.setDate(t.getDate() - 1); return dayKey(d) === dayKey(y) ? 'Yesterday' : d.toLocaleDateString('en-SG', { day: 'numeric', month: 'long' }); };
const listTime = (d) => { const t = new Date(); if (dayKey(d) === dayKey(t)) return hhmm(d); const y = new Date(); y.setDate(t.getDate() - 1); return dayKey(d) === dayKey(y) ? 'Yesterday' : d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' }); };
const initials = (t) => t.replace(/\(.*\)/, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const COLOURS = ['#b45309', '#0f766e', '#6d28d9', '#be123c', '#1d4ed8', '#4d7c0f'];
const colour = (name) => COLOURS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLOURS.length];
const TICK = (status) => `<svg class="ctick ctick--${status}" viewBox="0 0 16 11" aria-label="${status}" role="img"><path d="M1 6l3.2 3.2L10 2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>${status === 'sent' ? '' : '<path d="M6.5 8.5l.7.7L14 2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'}</svg>`;

let profile = null;
try { profile = JSON.parse(sessionStorage.getItem('profile') || 'null'); } catch { /* no profile */ }
const STUDENT = profile?.name || 'Sam';   // what staff see the student as
let role = 'student';                     // demo: whose screen this is, the student's, Mrs Tan's or a parent's
const viewer = () => (role === 'staff' ? STAFF[0][0] : 'me');
const nameOf = (who) => (who === 'me' && role === 'staff' ? STUDENT : who);
const sees = (m) => !m.only || role === 'staff' || m.only === 'me';   // a signed form shows only to its student and staff
const titleOf = (c) => (role === 'staff' && c.kind === 'centre' ? STUDENT : c.title);

let band = profile?.age === '18 or over' ? 'adult' : 'minor', chats = [], open = null, n = 0;
const chatEl = $('.chat'), list = $('[data-list]'), box = $('[data-box]'), empty = $('[data-empty]'), msgs = $('[data-msgs]');
const err = $('[data-err]'), form = $('[data-send]');

/* Online lessons: one chat for each tutor on a request, kept with the request (tuition.js) so both sides see it.
   An under-18 tutor's own parent is always in the chat, so no adult is ever alone with an under-18. */
let parentName = '';
try { parentName = sessionStorage.getItem('parent') || ''; } catch { /* sample parent */ }
const mapped = (r, a, side) => [
  ...(a.note ? [{ who: side === 'tutor' ? 'me' : a.name, text: a.note, ts: new Date(born(r)), st: 'read' }] : []),
  ...chatOf(r, keyOf(a)).map((m) => (m.sys ? { sys: true, text: m.text, ts: new Date(m.at) } : { who: m.who === side ? 'me' : side === 'tutor' ? 'Parent' : a.name, text: m.text, ts: new Date(m.at), st: 'read' }))];
const lessonChats = (side) => load().filter((r) => !r.next && (side === 'tutor' || r.mine)).flatMap((r) => r.apps.filter((a) => (side === 'tutor' ? !!a.me : true)).filter((a) => {
  const said = chatOf(r, keyOf(a)).length, mine = r.tutor && keyOf(r.tutor) === keyOf(a);
  return mine || said || (side === 'parent' && !r.tutor);   // a tutor can write once the parent has chosen them or messaged first
}).map((a) => {
  const other = side === 'tutor' ? (r.mine && parentName) || 'Parent' : a.name;
  return { id: ++n, kind: 'lesson', side, rid: r.id, key: keyOf(a), app: a, name: other, title: `${other}, ${title(r)}`, sub: title(r), members: [other], minor: a.minor, blocked: 0,
    closed: r.tutor && keyOf(r.tutor) !== keyOf(a), unread: unread(r, keyOf(a), side), msgs: mapped(r, a, side) };
}));
const one = (c) => c.kind === 'direct' || c.kind === 'lesson';

function seed() {
  n = 0;
  if (role === 'parent') { chats = lessonChats('parent'); open = null; return; }
  Object.keys(links).filter((k) => links[k].chat).forEach((k) => { links[k].on = false; });   // links to the chats being replaced
  const peers = Object.keys(PEOPLE).filter((p) => PEOPLE[p] === band);
  chats = [
    { id: ++n, kind: 'centre', title: CENTRE, sub: 'Staff: ' + STAFF.map((s) => s[0]).join(', '), members: STAFF.map((s) => s[0]), blocked: 0,
      unread: 1, msgs: [{ who: 'me', text: 'Hi, I applied for Homework club helpers.', ts: ago(1, 16, 5), st: 'read' }, { who: 'Mrs Tan', text: 'Hi! Thanks for applying to Homework club helpers. Do you have any questions before Wednesday?', ts: ago(0, 9, 12) }] },
    { id: ++n, kind: 'group', title: 'Homework club helpers', sub: `You, ${peers.join(', ')} and all centre staff`, members: [...peers, ...STAFF.map((s) => s[0])], staff: true, forms: band === 'minor', blocked: 0, band,
      unread: 2, msgs: [{ who: 'Ms Devi', text: 'Welcome to the Homework club group, everyone.', ts: ago(2, 11, 30) }, { who: peers[0], text: 'See you all at 3 pm on Wednesday?', ts: ago(0, 10, 40) }] },
    { id: ++n, kind: 'direct', title: peers[1], sub: 'One to one, same age band', members: [peers[1]], blocked: 0, unread: 0, msgs: [{ who: peers[1], text: 'Which subject are you taking?', ts: ago(1, 18, 2) }, { who: 'me', text: 'Maths and English. You?', ts: ago(1, 18, 20), st: 'read' }] },
    { id: ++n, kind: 'group', title: 'Reading buddies (ended)', sub: 'This role has ended', members: [...peers, ...STAFF.map((s) => s[0])], staff: true, closed: true, blocked: 0,
      unread: 0, msgs: [{ who: 'Ms Devi', text: 'Thank you all for a great term!', ts: ago(9, 17, 0) }] },
  ];
  if (band === 'minor') {   // rebuild the consent messages from what is kept in this tab
    const s = forms(), g = chats[1], mine = formOf('me');
    if (s.form) g.msgs.splice(1, 0, { who: 'Ms Devi', kind: 'form', text: s.form.name, ts: ago(2, 11, 32) });
    if (mine.file) g.msgs.push({ who: 'me', kind: 'signed', only: 'me', text: mine.file, ts: new Date(mine.at), st: 'read' });
  }
  newLink(chats[1]);
  if (role === 'student') chats.push(...lessonChats('tutor'));
  open = null;
}

const lastTs = (c) => c.msgs.filter((m) => m.ts).at(-1)?.ts || new Date(0);
const preview = (c) => {
  const m = c.msgs.filter((x) => !x.sys && sees(x)).at(-1);
  if (!m) return el('small', { textContent: 'No messages yet' });
  const sm = el('small');
  const me = m.who === viewer();
  if (me) sm.insertAdjacentHTML('beforeend', TICK(m.st || 'sent'));
  sm.append((me || one(c) ? '' : nameOf(m.who) + ': ') + m.text);
  return sm;
};
function renderList() {
  const q = $('[data-q]').value.trim().toLowerCase();
  const rows = chats.filter((c) => role !== 'staff' || c.members.some(isStaff)).filter((c) => !q || titleOf(c).toLowerCase().includes(q) || c.msgs.some((m) => sees(m) && m.text.toLowerCase().includes(q)))
    .sort((a, b) => lastTs(b) - lastTs(a));
  list.replaceChildren(...(rows.length ? rows : [el('li', { textContent: q || role !== 'parent' ? 'No chats found' : 'No chats yet. When a tutor applies, you can message them here.', style: 'padding:16px;color:#4b5b69' })]).map((c) => {
    if (!c.id) return c;
    const b = el('button', { type: 'button', className: 'row' },
      el('span', { className: 'avatar', textContent: initials(c.name || titleOf(c)) }),
      el('b', { textContent: titleOf(c) }),
      el('time', { textContent: c.msgs.some((m) => m.ts) ? listTime(lastTs(c)) : '' }),
      preview(c),
      c.unread ? el('span', { className: 'badge', textContent: c.unread, ariaLabel: `${c.unread} unread` }) : el('span'));
    b.setAttribute('aria-current', String(open === c));
    b.addEventListener('click', () => show(c));
    return el('li', {}, b);
  }));
}
$('[data-q]').addEventListener('input', renderList);

// keep: something changed in the background, so leave someone who has scrolled up where they are
function renderMsgs(keep = false) {
  const out = [];
  let day = '';
  open.msgs.filter(sees).forEach((m) => {
    if (m.ts && dayKey(m.ts) !== day) { day = dayKey(m.ts); out.push(el('li', { className: 'cday', textContent: dayLabel(m.ts) })); }
    if (m.sys) return out.push(el('li', { className: 'sys', textContent: m.text }));
    const me = m.who === viewer(), group = !one(open) && !me;
    const meta = el('span', { className: 'meta' }, hhmm(m.ts));
    if (me) meta.insertAdjacentHTML('beforeend', TICK(m.st || 'sent'));
    const li = el('li', { className: `bub ${me ? 'bub--me' : 'bub--them'}` });
    if (group) li.append(Object.assign(el('cite', { textContent: nameOf(m.who) }), { style: `color:${colour(nameOf(m.who))}` }));
    li.append(m.kind ? formCard(m) : el('p', { textContent: m.text }), meta);
    out.push(li);
  });
  const wrap = msgs.parentElement, top = wrap.scrollTop, stay = keep && wrap.scrollHeight - top - wrap.clientHeight > 80;
  msgs.replaceChildren(...out);
  wrap.scrollTop = stay ? top : wrap.scrollHeight;
}

function show(c) {
  open = c;
  c.unread = 0;
  empty.hidden = true; box.hidden = false;
  chatEl.classList.add('in-thread');
  $('[data-title]').textContent = c.name || titleOf(c);
  $('[data-avatar]').textContent = initials(c.name || titleOf(c));
  const vols = c.members.filter((m) => !isStaff(m));
  $('[data-sub]').textContent = c.kind === 'lesson' ? c.sub : role === 'staff' ? (c.kind === 'centre' ? 'Student, and all centre staff' : `You, ${[STUDENT, ...vols].join(', ')} + centre staff`) : c.kind === 'centre' ? c.sub : c.kind === 'direct' ? 'One to one' : `You${vols.length ? ', ' + vols.join(', ') : ''}${c.members.some(isStaff) ? ' + centre staff' : ''}`;
  const safe = $('[data-safe]');
  safe.textContent = c.kind === 'lesson'
    ? `${c.minor ? (c.side === 'tutor' ? "You're under 18, so your parent is in this chat too. " : `${c.name} is under 18, so ${c.name}'s parent is in this chat too. `) : ''}Our safety team can check any chat. Phone numbers and other apps can't be shared.`
    : c.kind === 'direct'
    ? 'One-to-one chats are only between two under-18s or two adults. Our safety team can check any chat.'
    : c.staff || c.kind === 'centre'
      ? 'Every staff member at the centre is in this chat, and our safety team can check it. No adult is ever alone in a chat with an under-18.'
      : 'Our safety team can check any chat with an under-18 in it. Phone numbers, links and other apps can\'t be shared.';
  $('[data-code]').hidden = !c.link;
  const waiting = !c.closed && volunteers(c) < need(c);
  const shut = $('[data-closed]'); shut.hidden = !c.closed;
  shut.textContent = c.kind !== 'lesson' ? 'This role has ended, so the chat is read-only. It is deleted 12 months after it closes.' : c.side === 'tutor' ? 'The parent chose another tutor, so this chat is read-only.' : 'You chose another tutor, so this chat is read-only.';
  const w = $('[data-waiting]');
  w.hidden = !waiting;
  w.textContent = `Waiting for people to join (${volunteers(c)} of ${need(c)}). Open Invite link to share the link; the chat starts when everyone is in.`;
  form.hidden = !!c.closed || waiting;
  err.hidden = true;
  if (c.kind === 'lesson') markSeen(c.rid, c.key, c.side);
  renderLesson(); renderConsent(); renderMsgs(); renderList();
  if (!c.closed && !waiting) $('#m').focus({ preventScroll: true });
}

/* Under the name in a lesson chat: the lesson it's about and the next thing to do. Then a first message or two to tap. */
function renderLesson() {
  const c = open, bar = $('[data-lbar]'), quick = $('[data-quick]'), prof = $('[data-profile]'), on = c?.kind === 'lesson';
  bar.hidden = !on; prof.hidden = !on || c.side === 'tutor'; quick.hidden = true;
  if (!on) return;
  const r = load().find((x) => x.id === c.rid), next = nextOf(r), acts = $('div', bar), back = c.side === 'parent' ? './parent.html' : './lessons.html';
  $('p', bar).textContent = next ? `Next lesson: ${fmt(next.date)}, ${clock(at(r, next))}` : `${when(r)}, ${money(r.pay)} a lesson`;
  acts.replaceChildren(!r.tutor && c.side === 'parent'
    ? btn(`Choose ${c.name}`, 'cbtn', () => { choose(r.id, r.apps.findIndex((a) => keyOf(a) === c.key)); refresh(c); })
    : el('a', { className: 'textbtn', href: back, textContent: 'Open lessons' }));
  if (c.closed || c.msgs.some((m) => m.who === 'me' && m.text !== c.app.note)) return;
  const ideas = c.side === 'parent' ? ['How do you usually run a lesson?', 'Can you start with the last test paper?'] : ['Hello! What should we cover first?', 'Is there a topic your child finds hard?'];
  quick.replaceChildren(...ideas.map((t) => btn(t, 'quick__b', () => { form.m.value = t; form.m.focus(); }))); quick.hidden = false;
}
// The request changed, so rebuild the lesson chats and stay in this one
function refresh(c) {
  chats = [...chats.filter((x) => x.kind !== 'lesson'), ...lessonChats(c.side)];
  const again = chats.find((x) => x.rid === c.rid && x.key === c.key);
  if (again) { show(again); again.msgs.push({ sys: true, text: `Booked. ${c.name} teaches every lesson from here.` }); renderMsgs(); }
}
$('[data-profile]').addEventListener('click', () => { const c = open, r = load().find((x) => x.id === c.rid); openProfile(c.app, { r }); });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = form.m.value.trim();
  if (!text || !open || open.closed) return;
  const bad = contactProblem(text);
  if (bad) {
    err.textContent = bad.message + ' Your message was not sent.';
    err.hidden = false;
    if (++open.blocked >= 3 && !open.reported) report(true);
    return;
  }
  err.hidden = true;
  const c = open, mine = { who: viewer(), text, ts: new Date(), st: 'sent' };
  c.msgs.push(mine);
  if (c.kind === 'lesson') { post(c.rid, c.key, { who: c.side, text }); markSeen(c.rid, c.key, c.side); $('[data-quick]').hidden = true; }
  form.reset(); renderMsgs(); renderList();
  const set = (st) => { mine.st = st; if (open === c) renderMsgs(true); renderList(); };
  setTimeout(() => set('delivered'), 700);
  setTimeout(() => set('read'), 2400);
  const sample = c.kind === 'lesson' && (c.side === 'parent' ? !c.app.me : !load().find((x) => x.id === c.rid)?.mine);   // demo: the other side is a sample, so answer once
  if (sample && !c.answered && !chatOf(load().find((x) => x.id === c.rid), c.key).some((m) => m.who && m.who !== c.side && !m.sys)) {
    c.answered = true;
    setTimeout(() => {
      const text = c.side === 'parent' ? "Thanks for your message. I'll reply properly this evening." : 'Thank you. That sounds good to us.';
      post(c.rid, c.key, { who: c.side === 'parent' ? 'tutor' : 'parent', text }); c.msgs.push({ who: c.side === 'parent' ? c.name : 'Parent', text, ts: new Date() });
      if (open === c) { markSeen(c.rid, c.key, c.side); renderMsgs(true); } else c.unread = (c.unread || 0) + 1; renderList();
    }, 2800);
  }
  if (c.kind === 'centre' && role === 'student') setTimeout(() => { c.msgs.push({ who: c.members[0], text: 'Thanks, noted. A staff member will reply in this chat shortly.', ts: new Date() }); if (open === c) renderMsgs(true); else c.unread = (c.unread || 0) + 1; renderList(); }, 2800);
});

function report(auto) {
  if (!open || open.reported) return;
  open.reported = true;
  open.msgs.push({ sys: true, text: auto ? 'Three messages were blocked for sharing contact details, so this chat was sent to our safety team.' : 'Reported. Our safety team will read this chat. If a child may be in danger, call 999 first.' });
  renderMsgs();
}
$('[data-report]').addEventListener('click', () => report(false));
$('[data-back]').addEventListener('click', () => { chatEl.classList.remove('in-thread'); open = null; renderList(); });

/* new chat: people are added only through an invite link */
const dlgNew = $('[data-dlg-new]'), fNew = $('[data-form-new]'), nerr = $('[data-nerr]');
const dlgCode = $('[data-dlg-code]');
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
const kind = () => fNew.elements.kind.value;
const sync = () => { fNew.querySelectorAll('[data-opt]').forEach((d) => { d.hidden = d.dataset.opt !== kind(); }); nerr.hidden = true; };
$('[data-new]').addEventListener('click', () => { fNew.reset(); sync(); dlgNew.showModal(); });
fNew.addEventListener('change', (e) => { if (e.target.name === 'kind') sync(); });
const fail = (m) => { nerr.textContent = m; nerr.hidden = false; };

function showLink() {
  const c = open, l = c.link && links[c.link];
  const on = l && l.on && l.expires > Date.now();
  $('[data-link-on]').hidden = !on;
  $('[data-link-off]').hidden = !!on;
  $('[data-offlink]').hidden = !on;
  $('[data-newlink]').textContent = on ? 'Make a new link' : 'Turn on a new link';
  if (on) {
    $('[data-linkurl]').value = linkUrl(c.link);
    $('[data-linkinfo]').textContent = `Works until ${new Date(l.expires).toLocaleDateString('en-SG', { day: 'numeric', month: 'long' })} (7 days). ` +
      (c.kind === 'direct' ? 'It works for one person, once. They must be in your age band.' : c.staff ? 'Centre staff are in this group, so adults and under-18s can both join.' : 'Only people in your age band can join, because no centre staff are in this group.');
  }
  $('[data-copy]').textContent = 'Copy link';
  $('[data-simmsg]').textContent = '';
  $('[data-sim]').replaceChildren(...Object.keys(PEOPLE).filter((p) => !c.members.includes(p)).map((p) => {
    const b = el('button', { type: 'button', className: 'cbtn cbtn--line', textContent: `${p} (${PEOPLE[p] === 'minor' ? 'under 18' : '18+'})` });
    b.addEventListener('click', () => { const r = joinWith(p, c.link); showLink(); $('[data-simmsg]').textContent = r.msg; if (open === c) show(c); });
    return b;
  }));
}
function openLink() { showLink(); dlgCode.showModal(); }
$('[data-code]').addEventListener('click', openLink);
$('[data-copy]').addEventListener('click', async (e) => {
  const url = $('[data-linkurl]').value;
  try { await navigator.clipboard.writeText(url); e.target.textContent = 'Copied'; } catch { $('[data-linkurl]').select(); e.target.textContent = 'Press Ctrl+C to copy'; }
});
$('[data-newlink]').addEventListener('click', () => { newLink(open); showLink(); });
$('[data-offlink]').addEventListener('click', () => { links[open.link].on = false; showLink(); });

// Someone opens an invite link. Rules: link on and in date; one-to-one links work once; no mixing adults and under-18s unless centre staff are in the group.
function joinWith(person, code) {
  const l = links[code];
  if (!l || !l.on || l.expires <= Date.now()) return { ok: false, msg: 'That link isn\'t valid, or it has been turned off or expired.' };
  const c = l.chat;
  const mine = person === 'me' && (c || chats.find((x) => x.from === code));
  if (mine) return { ok: true, msg: "You're already in this chat.", chat: mine };
  if (!c) {   // a sample link from someone else
    if (person === 'me' && l.sample.band !== band && !l.sample.staff) return { ok: false, msg: 'That group is for people in a different age band. Adults and under-18s can\'t join the same group unless centre staff are in it.' };
    const g = l.sample;
    chats.push({ id: ++n, from: code, kind: 'group', title: g.title, members: [...g.members], blocked: 0, band: g.band, staff: false, msgs: [{ sys: true, text: 'You joined this group.' }] });
    return { ok: true, msg: 'Joined.', chat: chats.at(-1) };
  }
  if (bandOf(person) !== c.band && !c.staff) return { ok: false, msg: `${person === 'me' ? 'You' : person} can't join: adults and under-18s can only be in a group together if centre staff are in it.` };
  if (c.kind === 'direct' && c.members.length >= 1) return { ok: false, msg: 'That link has already been used.' };
  c.members.push(person);
  c.msgs.push({ sys: true, text: `${person} joined the chat.` });
  if (c.kind === 'direct') l.on = false;
  if (volunteers(c) === need(c)) c.msgs.push({ sys: true, text: 'Everyone is in. You can start chatting.' });
  return { ok: true, msg: `${person} joined.` };
}

fNew.addEventListener('submit', (e) => {
  e.preventDefault();
  const k = kind();
  if (k === 'centre') { dlgNew.close(); return show(chats.find((x) => x.kind === 'centre')); }   // one chat per centre, always the whole staff team
  let c;
  if (k === 'direct') {
    c = { id: ++n, kind: 'direct', title: 'New one-to-one chat', members: [], band, blocked: 0, msgs: [{ sys: true, text: 'Send the invite link to one person in your age band.' }] };
  } else {
    const name = fNew.elements.gname.value.trim();
    if (!name) return fail('Give the group a name.');
    const staff = fNew.elements.staff.checked;
    c = { id: ++n, kind: 'group', title: name, members: staff ? STAFF.map((s) => s[0]) : [], staff, band, blocked: 0, msgs: [{ sys: true, text: 'Group created. Send the invite link to the people you want in it.' }] };
  }
  chats.push(c); newLink(c);
  dlgNew.close(); show(c); openLink();
});
fNew.elements.code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-join]').click(); } });   // Enter here means Join, not Start chat
$('[data-join]').addEventListener('click', () => {
  const raw = fNew.elements.code.value.trim();
  const code = (raw.match(/[?&]join=([A-Za-z0-9]+)/)?.[1] || raw).toUpperCase();
  if (!code) return fail('Paste an invite link or code.');
  const r = joinWith('me', code);
  if (!r.ok) return fail(r.msg);
  dlgNew.close(); show(r.chat);
});

/* Consent forms: staff send one form, each under-18 uploads a signed copy, staff tick each one */
const cons = $('[data-cons]'), cbody = $('[data-cbody]'), filePick = $('[data-file]'), dlgForm = $('[data-dlg-form]');
const urls = {};   // files chosen in this tab: 'form' or a person -> object URL
let onFile = null;
const btn = (text, cls, fn, label) => { const b = el('button', { type: 'button', className: cls, textContent: text }); if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };
const pickFile = (fn) => { onFile = fn; filePick.value = ''; filePick.click(); };
filePick.addEventListener('change', () => {
  const f = filePick.files[0];
  if (!f || !onFile) return;
  const bad = fileProblem(f);
  err.textContent = bad; err.hidden = !bad;
  if (!bad) onFile(f);
});
const keepUrl = (key, f) => { if (urls[key]) URL.revokeObjectURL(urls[key]); urls[key] = f && URL.createObjectURL(f); };
function view(key, name) {   // a file picked in this tab opens in a new one; sample files show a stand-in
  if (urls[key]) return void window.open(urls[key], '_blank', 'noopener');
  $('#f-h').textContent = name;
  $('[data-fkid]').textContent = key === 'form' ? '________' : nameOf(key) === 'me' ? 'you' : nameOf(key);
  $('[data-fsign]').textContent = key === 'form' ? '' : 'Signed';
  dlgForm.showModal();
}
const redraw = () => { if (open) { renderConsent(); renderMsgs(); } renderList(); };
const formChat = () => chats.find((c) => c.forms);
const under18 = (c) => ['me', ...c.members.filter((m) => PEOPLE[m] === 'minor')];

function formCard(m) {
  const card = el('div', { className: 'fcard' }), mine = formOf('me').state, acts = el('div', { className: 'fcard__go' });
  card.append(el('b', { textContent: m.text }));
  if (m.kind === 'signed') {
    card.append(el('span', { textContent: role === 'staff' ? 'Signed form. Only this student and staff can see it.' : 'Your signed form. Only you and staff can see it.' }));
    acts.append(btn('View', 'textbtn', () => view('me', m.text), `View ${m.text}`));
  } else {
    card.append(el('span', { textContent: 'Under 18? Ask a parent or guardian to sign this, then upload it here. A clear photo is fine.' }));
    acts.append(btn('Open form', 'textbtn', () => view('form', m.text)));
    if (role === 'student') {
      const now = { signed: 'Sent. Waiting for staff to approve it.', approved: 'Approved. You can start.', returned: 'Staff sent your form back. Upload a new signed copy.' }[mine];
      if (now) card.append(el('strong', { textContent: now }));
      if (mine !== 'approved') acts.prepend(btn(mine === 'signed' ? 'Replace signed form' : 'Upload signed form', mine === 'signed' ? 'textbtn' : 'cbtn', () => pickFile(uploadSigned)));
    }
  }
  card.append(acts);
  return card;
}
function uploadSigned(f) {
  const c = formChat();
  keepUrl('me', f);
  setPerson('me', { state: 'signed', file: f.name, at: Date.now() });
  c.msgs = c.msgs.filter((m) => m.kind !== 'signed');
  c.msgs.push({ who: 'me', kind: 'signed', only: 'me', text: f.name, ts: new Date(), st: 'delivered' });
  redraw();
}
function sendOut(name, f) {
  const c = formChat();
  keepUrl('form', f); sendForm(name);
  c.msgs = c.msgs.filter((m) => m.kind !== 'form');
  c.msgs.push({ who: viewer(), kind: 'form', text: name, ts: new Date(), st: 'delivered' });
  redraw();
  // Demo: two students send theirs back
  ['Aisha', 'Ben'].forEach((p, i) => setTimeout(() => {
    if (forms().form && formOf(p).state === 'none') { setPerson(p, { state: 'signed', file: `${p.toLowerCase()}-signed.pdf` }); if (open === c) renderConsent(); }
  }, 1500 * (i + 1)));
}
function decide(p, state) {
  setPerson(p, { state });
  const text = { approved: "'s consent form is approved. They can start.", signed: "'s approval was taken back.", returned: "'s consent form was sent back. They need to upload a new one." }[state];
  // Only this student and staff see the result
  if (p === 'me') formChat().msgs.push({ sys: true, only: 'me', get text() { return role === 'staff' ? STUDENT + text : { approved: 'Your consent form is approved. You can start.', signed: 'Your approval was taken back. Ask staff why.', returned: 'Your consent form was sent back. Upload a new signed copy.' }[state]; } });
  redraw();
}
function renderConsent() {
  const c = open;
  cons.hidden = !(role === 'staff' && c?.forms && !c.closed);
  if (cons.hidden) return;
  const held = document.activeElement?.closest?.('[data-p]')?.dataset.p;   // keep keyboard focus across the redraw
  const all = under18(c), done = all.filter((p) => formOf(p).state === 'approved').length;
  $('[data-ccount]').textContent = forms().form ? `${done} of ${all.length} approved` : 'Not sent yet';
  if (!forms().form) {
    cbody.replaceChildren(el('p', { textContent: 'Send your own consent form to this chat. Students under 18 return it signed by a parent or guardian.' }),
      el('div', { className: 'cons__go' }, btn('Choose your form', 'cbtn', () => pickFile((f) => sendOut(f.name, f))), btn('Use a sample form (demo)', 'textbtn', () => sendOut('Consent form.pdf'))));
    return;
  }
  const ul = el('ul');
  all.forEach((p) => {
    const f = formOf(p), who = nameOf(p), li = el('li');
    li.dataset.p = p;
    const box = el('input', { type: 'checkbox', checked: f.state === 'approved', disabled: !['signed', 'approved'].includes(f.state) });
    box.setAttribute('aria-label', `Approve ${who}'s consent form`);
    box.addEventListener('change', () => decide(p, box.checked ? 'approved' : 'signed'));
    li.append(el('label', {}, box, el('b', { textContent: who }), el('span', { textContent: { signed: 'Signed, check it', approved: 'Approved, can start', returned: 'Sent back' }[f.state] || 'Not signed yet' })));
    if (f.file && f.state !== 'returned') li.append(btn('View', 'textbtn', () => view(p, f.file), `View ${who}'s form`));
    if (f.state === 'signed') li.append(btn('Send back', 'textbtn textbtn--warn', () => decide(p, 'returned'), `Send back ${who}'s form`));
    ul.append(li);
  });
  cbody.replaceChildren(ul, el('p', { textContent: done === all.length ? 'All approved. Everyone can start.' : 'View each form, then tick to approve. Each student can start once theirs is ticked.' }));
  if (held) (cbody.querySelector(`[data-p="${held}"] input:not(:disabled)`) || $('summary', cons)).focus();
}
$('[data-restart]').addEventListener('click', () => { startOver(); Object.keys(urls).forEach((k) => keepUrl(k)); seed(); show(formChat()); });

$('[data-age]').value = band;
$('[data-age]').addEventListener('change', (e) => {
  const was = band, before = role, v = e.target.value;
  role = v === 'staff' || v === 'parent' ? v : 'student'; band = v === 'adult' ? 'adult' : 'minor';
  dress();
  if (band !== was || before === 'parent' || role === 'parent') seed();
  else if (role === 'student' && !chats.some((x) => x.kind === 'lesson')) chats.push(...lessonChats('tutor'));
  open = null; box.hidden = true; empty.hidden = false; chatEl.classList.remove('in-thread'); renderList(); });
// What the page says around the chats, for whoever is looking
function dress() {
  $('[data-restart]').hidden = role !== 'staff'; $('[data-new]').hidden = role !== 'student';
  const work = $('[data-work]'); [work.textContent, work.href] = { parent: ['My lessons', './parent.html'], staff: ['My roles', './centre.html'] }[role] || ['Volunteer', './roles.html'];
  $('[data-emptysay]').textContent = role === 'parent' ? 'Message the tutors who applied, and the ones you booked. Nobody else can message you.' : 'Message a community centre, someone you volunteer with, or start a group. Nobody can message a stranger.';
}
// Opened from a lesson: ?as=parent&lesson=ID&with=TUTOR goes straight to that chat
const here = new URLSearchParams(location.search);
let kindOf = here.get('as');
try { kindOf ||= { parent: 'parent', centre: 'staff' }[sessionStorage.getItem('who')]; } catch { /* a student */ }
if (kindOf === 'parent' || kindOf === 'staff') { role = kindOf; $('[data-age]').value = role; }
dress(); seed(); renderList();
if (here.get('lesson')) { const to = chats.find((c) => c.rid === here.get('lesson') && c.key === here.get('with')); if (to) show(to); }
// opened from an invite link: ?join=CODE
const pre = new URLSearchParams(location.search).get('join');
if (pre) { fNew.reset(); sync(); fNew.elements.code.value = pre; dlgNew.showModal(); }
