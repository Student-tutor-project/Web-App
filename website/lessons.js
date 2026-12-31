// For tutors: paid online lessons that parents have asked for. Apply, wait to be chosen, then teach.
// Demo: everything stays in this tab (see tuition.js). No money moves and nothing is sent.
import { contactProblem } from './chat-filter.js';
import { el, btn, fmt, money, time, title, when, span, dates, load, change, choose, owed, booking, sheet, chatUrl, unread } from './tuition.js?v=1';
import { editMe, mine as wrote, openProfile, profileOf, rateLine } from './tutors.js?v=1';
const $ = (s, r = document) => r.querySelector(s);
let me = null;
try { me = JSON.parse(sessionStorage.getItem('profile') || 'null'); } catch { /* not signed up */ }
const who = $('[data-who]'), state = $('[data-state]'), said = $('[data-say]'), filter = $('[data-filter]');
if (me?.name) { who.textContent = `Signed in as ${me.name}`; who.hidden = false; }
const minor = me?.age === 'Under 18', list = (s) => (s || '').split(', ').filter(Boolean);
const fits = (r) => list(me?.kids).includes(r.level) && list(me?.subjects).includes(r.subject);
const applied = (r) => r.apps.some((a) => a.me);
const say = (text) => { said.textContent = text; said.hidden = false; said.focus(); };

/* What parents see about you, and how you're rated */
const mineCard = $('[data-me]');
function standing() {
  mineCard.hidden = !me; if (!me) return;
  const a = { me: true, name: me.name, level: me.level, minor }, p = profileOf(a), t = el('div');
  t.append(el('strong', '', 'Your tutor profile'), p.taught || p.stars.length ? rateLine(a) : el('p', 'rate', wrote().about ? 'Parents can rate you after a lesson.' : 'Say a little about how you teach, so parents can choose you.'));
  const acts = el('div', 'mecard__act'), edit = () => editMe(() => { standing(); say('Profile saved.'); });
  acts.append(btn('See my profile', 'btn btn--quiet btn--small', () => openProfile(a, { own: true, checked: ready(), acts: [['Edit profile', 'btn btn--primary', edit]] })), btn('Edit', 'link-btn', edit));
  mineCard.replaceChildren(t, acts);
}

/* Nobody teaches for pay until our team has checked them */
const ready = () => me?.report === 'ok';
function banner() {
  const p = $('p', state), box = $('div', state);
  state.hidden = ready(); box.replaceChildren();
  if (ready()) return;
  const link = (text) => Object.assign(el('a', 'btn btn--primary btn--small', text), { href: './volunteer.html' });
  if (!me) { p.textContent = 'You need a tutor profile to apply. It takes about three minutes.'; box.append(link('Sign up')); }
  else if (!me.report) { p.textContent = 'Add your photo and report card before you apply for paid lessons.'; box.append(link('Add them')); }
  else {
    p.textContent = `We're checking your report card${minor ? " and asking your parent" : ''}. You can look around, then apply once that's done.`;
    box.append(btn('Demo: skip the check', 'btn btn--quiet btn--small', () => { me.report = 'ok'; try { sessionStorage.setItem('profile', JSON.stringify(me)); } catch { /* demo only */ } draw(); say("You're checked. You can apply now."); }));
  }
}

/* You can't be in two lessons at once */
const clash = (r) => { const mine = new Set(dates(r)); return load().find((x) => x.tutor?.me && r.start < x.start + x.len && x.start < r.start + r.len && x.lessons.some((l) => l.state === 'next' && mine.has(l.date))); };

function apply(r) {
  const d = sheet('talk', `Apply for ${title(r)}`), form = el('form'), q = el('div', 'q'), err = el('p', 'q__err'), nav = el('div', 'step__nav');
  const note = Object.assign(el('textarea'), { id: 'ap-note', rows: 3, maxLength: 200, placeholder: "I'm free at this time and got A1 for Maths." });
  const l = Object.assign(el('label', 'q__l', 'A short note to the parent (optional)'), { htmlFor: 'ap-note' });
  l.append(el('small', '', 'Leave out phone numbers and social media')); err.hidden = true; err.setAttribute('role', 'alert'); form.noValidate = true;
  const facts = el('dl', 'sum'); facts.append(...[['When', when(r)], ['Lessons', span(r)], ['Pay', `${money(r.pay)} a lesson, after each one`]].map(([k, v]) => { const x = el('div'); x.append(el('dt', '', k), el('dd', '', v)); return x; }));
  q.append(l, note, err); nav.append(Object.assign(el('button', 'btn btn--primary', 'Apply'), { type: 'submit' }), btn('Cancel', 'btn btn--quiet', () => d.close()));
  form.append(el('p', 'apply__at', 'Online'), el('h2', '', title(r)), facts, q, nav);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = note.value.trim(), other = clash(r), bad = other ? `You already teach ${title(other)} at that time.` : (text && contactProblem(text)?.message || '').replace('in chat', 'here');
    err.textContent = bad; err.hidden = !bad;
    if (bad) return note.focus();
    change(r.id, (x) => x.apps.unshift({ me: true, name: me.name, level: me.level, minor, note: text }));
    d.close(); draw(); say(`Applied for ${title(r)}. We'll tell you if the parent chooses you.`);
  });
  d.append(form); d.showModal(); note.focus();
}

function openCard(r) {
  const c = el('article', `vcard${r.mine ? ' is-new' : ''}`), top = el('p', 'vcard__top'), head = el('div', 'vcard__title'), tile = el('p', 'tile'), dl = el('dl', 'vcard__dl'), go = el('div', 'vcard__go');
  top.append(el('span', '', 'Online'), el('span', 'vcard__left', `${money(r.pay)} a lesson`));
  tile.setAttribute('aria-hidden', 'true'); tile.append(el('small', '', fmt(r.date, { weekday: 'short' })), fmt(r.date, { day: 'numeric', month: 'short' }));
  head.append(tile, el('h3', '', title(r)));
  dl.append(...[['When', when(r).split(', ').slice(0, -1).join(', ')], ['Time', time(r)], ['Lessons', r.count > 1 ? `${r.count}, weekly` : 'Just one'], ['In all', money(r.pay * r.count)]].map(([k, v]) => { const x = el('div'); x.append(el('dt', '', k), el('dd', '', v)); return x; }));
  const b = btn('Apply', 'btn btn--primary btn--small', () => apply(r)); b.setAttribute('aria-label', `Apply for ${title(r)}`); b.disabled = !ready(); go.append(b);
  c.append(top, head, ...(r.help ? [el('p', 'vcard__w', r.help)] : []), dl, go); return c;
}
function waiting(r) {
  const card = el('article', 'les__card'), head = el('div', 'les__head'), info = el('div'), foot = el('div', 'les__foot'), lost = !!r.tutor;
  info.append(el('h3', '', title(r)), el('p', '', `${when(r)}, online`)); head.append(info, el('p', 'les__pay', `${money(r.pay)} a lesson`));
  const drop = (text) => btn(text, 'link-btn', () => { change(r.id, (x) => { x.apps = x.apps.filter((a) => !a.me); }); draw(); say(lost ? 'Removed.' : 'Application withdrawn.'); });
  foot.append(lost ? drop('Remove') : drop('Withdraw'));
  if (r.chats?.me?.length) foot.append(Object.assign(el('a', 'btn btn--quiet btn--small', unread(r, 'me', 'tutor') ? `Messages (${unread(r, 'me', 'tutor')} new)` : 'Messages'), { href: chatUrl(r, 'me', 'tutor') }));
  if (!lost && !r.mine) foot.append(btn('Demo: the parent chooses you', 'link-btn', () => { choose(r.id, r.apps.findIndex((a) => a.me)); draw(); say(`You're booked for ${title(r)}. Say hello to the parent first.`); }));
  card.append(head, el('p', 'les__sub', lost ? 'The parent chose someone else this time.' : 'Waiting for the parent to choose.'), foot); return card;
}
function draw() {
  banner(); standing();
  const all = load(), booked = all.filter((r) => r.tutor?.me), mine = [...booked, ...all.filter((r) => applied(r) && !r.tutor?.me)], open = all.filter((r) => !r.tutor && !applied(r));
  $('[data-mine]').hidden = !mine.length;
  $('[data-list]').replaceChildren(...mine.map((r) => (r.tutor?.me ? booking(r, 'tutor', (msg) => { said.hidden = true; draw(); if (msg) say(msg); }) : waiting(r))));
  const got = booked.reduce((n, r) => n + r.lessons.filter((l) => l.state === 'paid').length * r.pay, 0), due = booked.reduce((n, r) => n + owed(r), 0);
  $('[data-earned]').textContent = booked.length ? `${money(got)} earned, ${money(due)} to come` : '';
  filter.hidden = !me;
  const only = !!me && $('[name=show]:checked', filter).value === 'me', shown = only ? open.filter(fits) : open, none = $('[data-none]');
  none.hidden = !!shown.length; none.textContent = only && open.length ? 'Nothing fits your levels and subjects right now. Tap All to see the rest.' : 'No parents are looking right now. Check back soon.';
  $('[data-open]').replaceChildren(...shown.map(openCard));
}
filter.addEventListener('change', draw);
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
draw();
