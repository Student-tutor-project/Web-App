// Messages demo. Chats live in this tab only; nothing is sent or saved.
// Rules shown here match the real chat design: logged-in only, no strangers, a centre chat always
// includes every staff member, one-to-one chats only within an age band, groups need 3+, no contact details.
import { contactProblem } from './chat-filter.js';

const STAFF = [['Mrs Tan', 'Centre manager'], ['Mr Lim', 'Programme officer'], ['Ms Devi', 'Volunteer coordinator']];
const PEOPLE = { Aisha: 'minor', Ben: 'minor', Marcus: 'adult', Priya: 'adult' };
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

let band = 'minor', chats = [], open = null, n = 0;
const chatEl = $('.chat'), list = $('[data-list]'), box = $('[data-box]'), empty = $('[data-empty]'), msgs = $('[data-msgs]');
const err = $('[data-err]'), form = $('[data-send]');

function seed() {
  n = 0;
  const peers = Object.keys(PEOPLE).filter((p) => PEOPLE[p] === band);
  chats = [
    { id: ++n, kind: 'centre', title: CENTRE, sub: 'Staff: ' + STAFF.map((s) => s[0]).join(', '), members: STAFF.map((s) => s[0]), blocked: 0,
      unread: 1, msgs: [{ who: 'me', text: 'Hi, I applied for Homework club helpers.', ts: ago(1, 16, 5), st: 'read' }, { who: 'Mrs Tan', text: 'Hi! Thanks for applying to Homework club helpers. Do you have any questions before Wednesday?', ts: ago(0, 9, 12) }] },
    { id: ++n, kind: 'group', title: 'Homework club helpers', sub: `You, ${peers.join(', ')} and all centre staff`, members: [...peers, ...STAFF.map((s) => s[0])], staff: true, blocked: 0, band,
      unread: 2, msgs: [{ who: 'Ms Devi', text: 'Welcome to the Homework club group, everyone.', ts: ago(2, 11, 30) }, { who: peers[0], text: 'See you all at 3 pm on Wednesday?', ts: ago(0, 10, 40) }] },
    { id: ++n, kind: 'direct', title: peers[1], sub: 'One to one, same age band', members: [peers[1]], blocked: 0, unread: 0, msgs: [{ who: peers[1], text: 'Which subject are you taking?', ts: ago(1, 18, 2) }, { who: 'me', text: 'Maths and English. You?', ts: ago(1, 18, 20), st: 'read' }] },
    { id: ++n, kind: 'group', title: 'Reading buddies (ended)', sub: 'This role has ended', members: [...peers, ...STAFF.map((s) => s[0])], staff: true, closed: true, blocked: 0,
      unread: 0, msgs: [{ who: 'Ms Devi', text: 'Thank you all for a great term!', ts: ago(9, 17, 0) }] },
  ];
  newLink(chats[1]);
  open = null;
}

const lastTs = (c) => c.msgs.filter((m) => m.ts).at(-1)?.ts || new Date(0);
const preview = (c) => {
  const m = c.msgs.filter((x) => !x.sys).at(-1);
  if (!m) return el('small', { textContent: 'No messages yet' });
  const sm = el('small');
  if (m.who === 'me') sm.insertAdjacentHTML('beforeend', TICK(m.st || 'sent'));
  sm.append((m.who === 'me' ? '' : c.kind === 'direct' ? '' : m.who + ': ') + m.text);
  return sm;
};
function renderList() {
  const q = $('[data-q]').value.trim().toLowerCase();
  const rows = chats.filter((c) => !q || c.title.toLowerCase().includes(q) || c.msgs.some((m) => m.text.toLowerCase().includes(q)))
    .sort((a, b) => lastTs(b) - lastTs(a));
  list.replaceChildren(...(rows.length ? rows : [el('li', { textContent: 'No chats found', style: 'padding:16px;color:#4b5b69' })]).map((c) => {
    if (!c.id) return c;
    const b = el('button', { type: 'button', className: 'row' },
      el('span', { className: 'avatar', textContent: initials(c.title) }),
      el('b', { textContent: c.title }),
      el('time', { textContent: c.msgs.some((m) => m.ts) ? listTime(lastTs(c)) : '' }),
      preview(c),
      c.unread ? el('span', { className: 'badge', textContent: c.unread, ariaLabel: `${c.unread} unread` }) : el('span'));
    b.setAttribute('aria-current', String(open === c));
    b.addEventListener('click', () => show(c));
    return el('li', {}, b);
  }));
}
$('[data-q]').addEventListener('input', renderList);

function renderMsgs() {
  const out = [];
  let day = '';
  open.msgs.forEach((m) => {
    if (m.ts && dayKey(m.ts) !== day) { day = dayKey(m.ts); out.push(el('li', { className: 'cday', textContent: dayLabel(m.ts) })); }
    if (m.sys) return out.push(el('li', { className: 'sys', textContent: m.text }));
    const me = m.who === 'me', group = open.kind !== 'direct' && !me;
    const meta = el('span', { className: 'meta' }, hhmm(m.ts));
    if (me) meta.insertAdjacentHTML('beforeend', TICK(m.st || 'sent'));
    const li = el('li', { className: `bub ${me ? 'bub--me' : 'bub--them'}` });
    if (group) li.append(Object.assign(el('cite', { textContent: m.who }), { style: `color:${colour(m.who)}` }));
    li.append(el('p', { textContent: m.text }), meta);
    out.push(li);
  });
  msgs.replaceChildren(...out);
  const wrap = msgs.parentElement;
  wrap.scrollTop = wrap.scrollHeight;
}

function show(c) {
  open = c;
  c.unread = 0;
  empty.hidden = true; box.hidden = false;
  chatEl.classList.add('in-thread');
  $('[data-title]').textContent = c.title;
  $('[data-avatar]').textContent = initials(c.title);
  const vols = c.members.filter((m) => !isStaff(m));
  $('[data-sub]').textContent = c.kind === 'centre' ? c.sub : c.kind === 'direct' ? 'One to one' : `You${vols.length ? ', ' + vols.join(', ') : ''}${c.members.some(isStaff) ? ' + centre staff' : ''}`;
  const safe = $('[data-safe]');
  safe.textContent = c.kind === 'direct'
    ? 'One-to-one chats are only between two under-18s or two adults. Our safety team can check any chat.'
    : c.staff || c.kind === 'centre'
      ? 'Every staff member at the centre is in this chat, and our safety team can check it. No adult is ever alone in a chat with an under-18.'
      : 'Our safety team can check any chat with an under-18 in it. Phone numbers, links and other apps can\'t be shared.';
  $('[data-code]').hidden = !c.link;
  const waiting = !c.closed && volunteers(c) < need(c);
  $('[data-closed]').hidden = !c.closed;
  const w = $('[data-waiting]');
  w.hidden = !waiting;
  w.textContent = `Waiting for people to join (${volunteers(c)} of ${need(c)}). Open Invite link to share the link; the chat starts when everyone is in.`;
  form.hidden = !!c.closed || waiting;
  err.hidden = true;
  renderMsgs(); renderList();
  if (!c.closed && !waiting) $('#m').focus({ preventScroll: true });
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
  const c = open, mine = { who: 'me', text, ts: new Date(), st: 'sent' };
  c.msgs.push(mine);
  form.reset(); renderMsgs(); renderList();
  const set = (st) => { mine.st = st; if (open === c) renderMsgs(); renderList(); };
  setTimeout(() => set('delivered'), 700);
  setTimeout(() => set('read'), 2400);
  if (c.kind === 'centre') setTimeout(() => { c.msgs.push({ who: c.members[0], text: 'Thanks, noted. A staff member will reply in this chat shortly.', ts: new Date() }); if (open === c) renderMsgs(); else c.unread = (c.unread || 0) + 1; renderList(); }, 2800);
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
  if (!c) {   // a sample link from someone else
    if (person === 'me' && l.sample.band !== band && !l.sample.staff) return { ok: false, msg: 'That group is for people in a different age band. Adults and under-18s can\'t join the same group unless centre staff are in it.' };
    const g = l.sample;
    chats.push({ id: ++n, kind: 'group', title: g.title, members: [...g.members], blocked: 0, band: g.band, staff: false, msgs: [{ sys: true, text: 'You joined this group.' }] });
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
$('[data-join]').addEventListener('click', () => {
  const raw = fNew.elements.code.value.trim();
  const code = (raw.match(/[?&]join=([A-Za-z0-9]+)/)?.[1] || raw).toUpperCase();
  if (!code) return fail('Paste an invite link or code.');
  const r = joinWith('me', code);
  if (!r.ok) return fail(r.msg);
  dlgNew.close(); show(r.chat);
});

$('[data-age]').addEventListener('change', (e) => { band = e.target.value; seed(); box.hidden = true; empty.hidden = false; chatEl.classList.remove('in-thread'); renderList(); });
seed(); renderList();
// opened from an invite link: ?join=CODE
const pre = new URLSearchParams(location.search).get('join');
if (pre) { fNew.reset(); sync(); fNew.elements.code.value = pre; dlgNew.showModal(); }
