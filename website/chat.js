// Messages demo. Chats live in this tab only; nothing is sent or saved.
// Rules shown here match the real chat design: logged-in only, no strangers, a centre chat always
// includes every staff member, one-to-one chats only within an age band, groups need 3+, no contact details.
import { contactProblem } from './chat-filter.js';

const STAFF = [['Mrs Tan', 'Programme lead'], ['Mr Lim', 'Programme officer'], ['Ms Devi', 'Volunteer coordinator']];
const PEOPLE = { Aisha: 'minor', Ben: 'minor', Marcus: 'adult', Priya: 'adult' };
const CENTRE = 'Little Lighthouse Learning';
const CODES = {
  KTR482: { title: '3E Service Learning', members: ['Aisha', 'Ben'], band: 'minor', staff: false },
  // An organisation's invite code: joins its chat for a role straight away, with every staff member in it
  LLH314: { title: 'Homework club helpers, Little Lighthouse Learning', members: ['Mrs Tan', 'Mr Lim', 'Ms Devi'], band: 'any', staff: true, org: true },
};

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const rand = () => Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('');
const time = () => new Date().toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' });

let band = 'minor', chats = [], open = null, n = 0;
const chatEl = $('.chat'), list = $('[data-list]'), box = $('[data-box]'), empty = $('[data-empty]'), msgs = $('[data-msgs]');
const err = $('[data-err]'), form = $('[data-send]');

function seed() {
  n = 0;
  const peers = Object.keys(PEOPLE).filter((p) => PEOPLE[p] === band);
  chats = [
    { id: ++n, kind: 'centre', title: CENTRE, sub: 'Staff: ' + STAFF.map((s) => s[0]).join(', '), members: STAFF.map((s) => s[0]), blocked: 0,
      msgs: [{ who: 'Mrs Tan', text: 'Hi! Thanks for applying to Homework club helpers. Do you have any questions before Wednesday?', t: '9:12 am' }] },
    { id: ++n, kind: 'group', title: 'Homework club helpers', sub: `You, ${peers.join(', ')} and all the organisation's staff`, members: [...peers, ...STAFF.map((s) => s[0])], staff: true, code: rand(), blocked: 0,
      msgs: [{ who: peers[0], text: 'See you all at 3 pm on Wednesday?', t: '10:40 am' }] },
    { id: ++n, kind: 'direct', title: peers[1], sub: 'One to one, same age band', members: [peers[1]], blocked: 0, msgs: [{ who: peers[1], text: 'Which subject are you taking?', t: 'Yesterday' }] },
    { id: ++n, kind: 'group', title: 'Reading buddies (ended)', sub: 'This role has ended', members: [...peers, ...STAFF.map((s) => s[0])], staff: true, closed: true, blocked: 0,
      msgs: [{ who: 'Ms Devi', text: 'Thank you all for a great term!', t: '12 Dec' }] },
  ];
  open = null;
}

function renderList() {
  list.replaceChildren(...chats.map((c) => {
    const last = c.msgs.at(-1);
    const b = el('button', { type: 'button' }, el('b', {}, c.title, el('span', { className: 'tag', textContent: c.kind === 'centre' ? 'Organisation' : c.kind === 'group' ? 'Group' : 'Direct' })), el('small', { textContent: last ? `${last.who === 'me' ? 'You' : last.who}: ${last.text}` : 'No messages yet' }));
    b.setAttribute('aria-current', String(open === c));
    b.addEventListener('click', () => show(c));
    return el('li', {}, b);
  }));
}

function renderMsgs() {
  msgs.replaceChildren(...open.msgs.map((m) => m.sys
    ? el('li', { className: 'sys', textContent: m.text })
    : el('li', { className: m.who === 'me' ? 'me' : '' }, el('cite', { textContent: m.who === 'me' ? 'You' : m.who }), m.text)));
  msgs.scrollTop = msgs.scrollHeight;
}

function show(c) {
  open = c;
  empty.hidden = true; box.hidden = false;
  chatEl.classList.add('in-thread');
  $('[data-title]').textContent = c.title;
  $('[data-sub]').textContent = c.sub;
  const safe = $('[data-safe]');
  safe.hidden = false;
  safe.textContent = c.kind === 'direct'
    ? 'One-to-one chats are only between two under-18s or two adults. Our safety team can check any chat.'
    : c.staff || c.kind === 'centre'
      ? 'Every staff member at the organisation is in this chat, and our safety team can check it. No adult is ever alone in a chat with an under-18.'
      : 'Our safety team can check any chat with an under-18 in it.';
  $('[data-code]').hidden = !(c.kind === 'group' && c.code);
  $('[data-closed]').hidden = !c.closed;
  form.hidden = !!c.closed;
  err.hidden = true;
  renderMsgs(); renderList();
}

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
  open.msgs.push({ who: 'me', text, t: time() });
  form.reset(); renderMsgs(); renderList();
  const c = open;
  if (c.kind === 'centre') setTimeout(() => { c.msgs.push({ who: c.members[0], text: 'Thanks, noted. A staff member will reply in this chat shortly.', t: time() }); if (open === c) renderMsgs(); renderList(); }, 1200);
});

function report(auto) {
  if (!open || open.reported) return;
  open.reported = true;
  open.msgs.push({ sys: true, text: auto ? 'Three messages were blocked for sharing contact details, so this chat was sent to our safety team.' : 'Reported. Our safety team will read this chat. If a child may be in danger, call 999 first.' });
  renderMsgs();
}
$('[data-report]').addEventListener('click', () => report(false));
$('[data-back]').addEventListener('click', () => { chatEl.classList.remove('in-thread'); });

/* new chat */
const dlgNew = $('[data-dlg-new]'), fNew = $('[data-form-new]'), nerr = $('[data-nerr]');
const dlgCode = $('[data-dlg-code]');
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
const kind = () => fNew.elements.kind.value;
const sync = () => {
  fNew.querySelectorAll('[data-opt]').forEach((d) => { d.hidden = d.dataset.opt !== kind(); });
  $('[data-who]').replaceChildren(...Object.keys(PEOPLE).filter((p) => PEOPLE[p] === band).map((p) => el('option', { value: p, textContent: p })));
  $('[data-people]').replaceChildren(...Object.keys(PEOPLE).map((p) => el('label', { className: 'opt' }, el('input', { type: 'checkbox', name: 'p', value: p }), el('span', { textContent: `${p} (${PEOPLE[p] === 'minor' ? 'under 18' : '18 or over'})` }))));
  nerr.hidden = true;
};
$('[data-new]').addEventListener('click', () => { fNew.reset(); sync(); dlgNew.showModal(); });
fNew.addEventListener('change', (e) => { if (e.target.name === 'kind') sync(); });
const fail = (m) => { nerr.textContent = m; nerr.hidden = false; };
fNew.addEventListener('submit', (e) => {
  e.preventDefault();
  const k = kind();
  let c;
  if (k === 'centre') {
    c = chats.find((x) => x.kind === 'centre');   // one chat per centre, always the whole staff team
  } else if (k === 'direct') {
    const who = fNew.elements.who.value;
    if (PEOPLE[who] !== band) return fail('One-to-one chats are only between two under-18s or two adults.');
    c = chats.find((x) => x.kind === 'direct' && x.title === who) || (chats.push({ id: ++n, kind: 'direct', title: who, sub: 'One to one, same age band', members: [who], blocked: 0, msgs: [] }), chats.at(-1));
  } else {
    const picked = [...fNew.querySelectorAll('[name=p]:checked')].map((x) => x.value), staff = fNew.elements.staff.checked, name = fNew.elements.gname.value.trim();
    if (!name) return fail('Give the group a name.');
    if (picked.length < 2) return fail('A group needs at least 3 people, counting you. Pick 2 or more.');
    const bands = new Set([band, ...picked.map((p) => PEOPLE[p])]);
    if (bands.size > 1 && !staff) return fail('Adults and under-18s can only be in a group together if the organisation\'s staff team is in it. Tick "Include staff" or change who you pick.');
    chats.push({ id: ++n, kind: 'group', title: name, sub: `You, ${picked.join(', ')}${staff ? ' and all the organisation\'s staff' : ''}`, members: [...picked, ...(staff ? STAFF.map((s) => s[0]) : [])], staff, code: rand(), blocked: 0, msgs: [{ sys: true, text: 'Group created. Share the invite code from the top right.' }] });
    c = chats.at(-1);
  }
  dlgNew.close(); show(c);
});
function joinCode(code) {
  const g = CODES[code];
  if (!g) return fail('That code isn\'t valid, or it has expired. Codes last 7 days.');
  if (g.band !== band && !g.staff) return fail('That group is for people in a different age band. Adults and under-18s can\'t join the same group by code unless the organisation\'s staff are in it.');
  const hello = g.org ? [{ sys: true, text: 'You joined with an invite code. No application needed.' }, { who: g.members[0], text: 'Welcome! We meet on Wednesdays, 3 to 5 pm. Any questions, ask here.', t: time() }] : [{ sys: true, text: 'You joined this group.' }];
  chats.push({ id: ++n, kind: 'group', title: g.title, sub: g.org ? `You and all the organisation's staff` : `You, ${g.members.join(', ')}`, members: g.members, staff: g.staff, blocked: 0, msgs: hello });
  dlgNew.close(); show(chats.at(-1));
}
$('[data-join]').addEventListener('click', () => joinCode(fNew.elements.code.value.trim().toUpperCase()));
$('[data-code]').addEventListener('click', () => { $('[data-bigcode]').textContent = open.code; dlgCode.showModal(); });

$('[data-age]').addEventListener('change', (e) => { band = e.target.value; seed(); box.hidden = true; empty.hidden = false; chatEl.classList.remove('in-thread'); renderList(); });
seed(); renderList();
/* Arrived from the Volunteer page with an invite code */
const invited = new URLSearchParams(location.search).get('join');
if (invited) {
  renderList(); dlgNew.showModal(); fNew.elements.code.value = invited.toUpperCase(); joinCode(invited.toUpperCase()); renderList();
  history.replaceState(null, '', location.pathname);
}
