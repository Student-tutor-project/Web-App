// Volunteer page for a signed-in student: real roles, groups, applications and approved hours.
// The database checks every rule (age, group lead, one application each); this page only draws and asks.
import { el, live, says } from './live.js';
import { show } from './signups.js?v=1';
const $ = (s, r = document) => r.querySelector(s);
const day = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (k, o = { day: 'numeric', month: 'short' }) => day(k).toLocaleDateString('en-SG', o);
const clock = (hm) => { const [h, m] = hm.split(':').map(Number), H = h % 24; return `${H % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${H < 12 ? 'am' : 'pm'}`; };
const button = (text, cls, fn) => { const b = Object.assign(el('button', cls, text), { type: 'button' }); b.addEventListener('click', () => fn(b)); return b; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let db, via, roles = [], hours = [], signups = [], isOrg = false;

export async function start(me) {
  ({ db, via } = me);
  live();
  document.querySelectorAll('.bar__nav a[href*="portfolio"], .bar__nav a[href*="chat"]').forEach((a) => { a.hidden = true; }); // still samples
  const who = $('[data-who]');
  who.textContent = `Signed in as ${via.profile?.first_name || me.session.user.email}`; who.hidden = false;
  $('.bar__nav').prepend(Object.assign(el('a', 'nav-keep', 'My account'), { href: './account.html' }));
  if (!via.profile) {
    const { data } = await db.rpc('my_org');
    isOrg = !!data;
    const first = $('[data-first]');
    first.hidden = isOrg; first.replaceChildren('Finish your profile to apply. ', Object.assign(el('a', '', 'Add your details'), { href: './volunteer.html' }), '.');
  }
  await refresh();
}

const say = (text, bad) => { const p = $('[data-livesay]'); p.textContent = text; p.className = bad ? 'q__err' : 'vlive__ok'; p.hidden = !text; if (text) p.focus(); };

async function refresh() {
  const [a, b, c, d] = await Promise.all([db.rpc('via_role_cards'), db.rpc('my_via'), db.rpc('my_via_hours'), db.rpc('my_signups')]);
  if (a.error || b.error || d.error) return say("We couldn't load the roles. Refresh the page to try again.", true);
  roles = a.data; via = b.data; signups = d.data || []; hours = (c.data || []).filter((h) => h.status === 'confirmed');
  draw();
}
// Run one change, then show the saved result.
async function run(btn, fn, args, ok) {
  btn.disabled = true;
  const { data, error } = await db.rpc(fn, args);
  btn.disabled = false;
  if (error) return { bad: says(error) };
  await refresh();
  if (ok) say(ok);
  return { data };
}
const doIt = async (...a) => { const r = await run(...a); if (r.bad) say(r.bad, true); };

function card(r) {
  const app = via.applications.find((x) => x.role_id === r.id && /waiting|accepted/.test(x.status));
  const no = !app && via.applications.find((x) => x.role_id === r.id && x.status === 'declined');
  const left = Math.max(0, r.places - r.filled), a = r.dates[0], z = r.dates.at(-1), many = r.dates.length > 1;
  const c = el('article', `vcard${app ? ' is-applied' : left ? '' : ' is-full'}`), top = el('p', 'vcard__top');
  top.append(el('span', '', r.org), el('span', `vcard__left${left ? '' : ' is-full'}`, left ? `${plural(left, 'place')} left` : 'Full'));
  const head = el('div', 'vcard__title'), tile = el('p', 'tile'); tile.setAttribute('aria-hidden', 'true');
  tile.append(el('small', '', many ? `${r.dates.length} dates` : fmt(a, { weekday: 'short' })), fmt(a));
  head.append(tile, el('h3', '', r.title));
  const dl = el('dl', 'vcard__dl');
  [['When', `${many ? `${fmt(a)} to ${fmt(z)}` : fmt(a, { weekday: 'long', day: 'numeric', month: 'short' })}, ${clock(r.start)} to ${clock(r.end)}`], ['Where', r.where],
    ['How long', many ? plural(r.dates.length, 'session') : 'One session'], ['Children', r.levels.join(', ')], ['Subjects', r.subjects.join(', ')],
    ['Room', app?.room], ['Address', app?.address]].filter(([, v]) => v).forEach(([t, v]) => { const w = el('div'); w.append(el('dt', '', t), el('dd', '', v)); dl.append(w); });
  c.append(top, head); if (r.what) c.append(el('p', 'vcard__w', r.what)); c.append(dl);
  if (many) {
    const box = el('div', 'vcard__dates'), ul = el('ul');
    r.dates.slice(0, 6).forEach((k) => { const li = el('li'); li.append(el('small', '', fmt(k, { weekday: 'short' })), fmt(k)); ul.append(li); });
    if (r.dates.length > 6) ul.append(el('li', '', `+${r.dates.length - 6} more`));
    box.append(ul); c.append(box);
  }
  const go = el('div', 'vcard__go');
  const see = () => Object.assign(el('a', 'link-btn', 'See your sign-ups'), { href: '#signups' });
  if (app) {
    const mine = signups.find((x) => x.id === app.id), st = statusOf(mine || app);
    go.append(el('span', `su__pill su__pill--${st}`, { approved: 'Approved', pending: 'Pending', waitlisted: 'Waitlisted' }[st]), see());
  } else if (no) go.append(el('span', 'su__pill', 'Not this time'), el('span', '', 'The organisation chose other volunteers for this role.'));
  else {
    if (via.profile) go.append(button(left ? 'Apply' : 'Join waitlist', 'btn btn--primary btn--small', () => ask(r)));
    go.append(el('span', 'vcard__age', `Aged ${r.min_age} and up`));
  }
  c.append(go);
  return c;
}

function draw() {
  const long = (r) => (day(r.dates.at(-1)) - day(r.dates[0])) / 864e5 > 14;
  [['#st-h', roles.filter((r) => !long(r)), 'No short roles right now.'], ['#lt-h', roles.filter(long), 'No term-long roles right now.']].forEach(([h, list, none]) => {
    const col = $(h).parentElement;
    col.querySelectorAll('.vcard, .vlive__none').forEach((x) => x.remove());
    col.append(...(list.length ? list.map(card) : [el('p', 'vlive__none', `${none} Check back soon.`)]));
  });
  $('.vcols').hidden = false;
  groups();
  mine();
  const box = $('[data-livehours]'), total = hours.reduce((n, h) => n + Number(h.hours), 0);
  box.replaceChildren(...(hours.length ? [el('p', 'vlive__total', `${plural(total, 'hour')} approved`), Object.assign(el('ul', 'vlive__list'), {})] : [el('p', 'vlive__none', 'No approved hours yet.')]));
  hours.forEach((h) => box.lastChild.append(el('li', '', `${fmt(h.date, { day: 'numeric', month: 'short', year: 'numeric' })}: ${plural(Number(h.hours), 'hour')}, ${h.role}, ${h.centre}`)));
}

const statusOf = (x) => (x.status === 'accepted' ? 'approved' : x.status === 'declined' ? 'declined' : x.status === 'withdrawn' ? 'dropped' : x.size > x.left ? 'waitlisted' : 'pending');
/* Your sign-ups */
function mine() {
  const items = signups.map((x) => ({ ...x, key: x.id, time: `${clock(x.start)} to ${clock(x.end)}`, status: statusOf(x), away: x.away }));
  const call = async (fn, args) => { const { error } = await db.rpc(fn, args); if (error) return says(error); await refresh(); return ''; };
  show(items, {
    cancel: (x) => call('withdraw_via_application', { p_app: x.id }),
    leave: (x, why) => call('withdraw_via_application', { p_app: x.id, p_reason: why }),
    away: (x, date, on, why = '') => call('set_via_absence', { p_role: x.role_id, p_date: date, p_away: on, p_reason: why }),
  }, !!via.profile);
}

function groups() {
  const wrap = $('[data-groups]');
  wrap.hidden = !via.profile;
  $('[data-grouplist]').replaceChildren(...via.groups.map((g) => {
    const li = el('li'), names = g.members.map((m) => `${m.name}${m.me ? ' (you)' : ''}`).join(', ');
    li.append(el('h3', '', g.name), el('p', '', `${plural(g.members.length, 'person').replace('persons', 'people')}: ${names}`));
    if (g.locked) li.append(el('p', '', 'This group has applied for a role, so nobody new can join.'));
    else { const p = el('p', '', 'Code to share: '); p.append(el('strong', '', g.code)); li.append(p); }
    li.append(button('Leave group', 'link-btn', (b) => { if (confirm(`Leave ${g.name}?`)) doIt(b, 'leave_via_group', { p_group: g.id }, `You've left ${g.name}.`); }));
    return li;
  }));
}
[['[data-newgroup]', 'create_via_group', 'p_name', 'Give your group a name of 2 letters or more.', (v) => v.length >= 2, 'Group made. Share its code with your friends.'],
  ['[data-joingroup]', 'join_via_group', 'p_code', 'Enter the 6-character code.', (v) => v.replace(/[^a-z0-9]/gi, '').length === 6, "You've joined the group."]].forEach(([s, fn, key, need, good, ok]) => {
  const f = $(s), err = $('.q__err', f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('input', f).value.trim();
    err.hidden = true;
    if (!good(v)) { err.textContent = need; err.hidden = false; return $('input', f).focus(); }
    const r = await run($('button', f), fn, { [key]: v }, ok);
    if (r.bad) { err.textContent = r.bad; err.hidden = false; } else f.reset();
  });
});

/* Apply: alone, or for a group you lead */
const dlg = $('[data-liveapply]'), form = $('form', dlg);
let role = null;
function ask(r) {
  role = r;
  $('[data-title]', dlg).textContent = r.title; $('[data-at]', dlg).textContent = r.org;
  const mine = via.groups.filter((g) => g.lead);
  const opt = (value, text, off) => { const l = el('label', 'opt'); l.append(Object.assign(el('input'), { type: 'radio', name: 'who', value, checked: value === '', disabled: !!off }), el('span', '', text)); return l; };
  $('.chips', dlg).replaceChildren(opt('', 'On my own'), ...mine.map((g) => opt(g.id, `${g.name} (${g.members.length})`, g.members.length < 2 || g.members.length > r.places)));
  $('[data-grouphint]', dlg).textContent = mine.length ? `A group needs at least 2 people and no more than the ${plural(r.places, 'place')} on this role. Only the person who made the group can apply for it.` : 'To apply with friends, make a group further down this page first.';
  $('.q__err', dlg).hidden = true; form.elements.note.value = '';
  dlg.showModal();
}
$('[data-cancel]', dlg).addEventListener('click', () => dlg.close());
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const group = form.elements.who.value ?? $('[name=who]:checked', dlg).value;
  const r = await run($('[type=submit]', dlg), 'apply_via_role', { p_role: role.id, p_group: group || null, p_note: form.elements.note.value.trim() }, `Applied for ${role.title}. The organisation will reply here.`);
  if (r.bad) { const x = $('.q__err', dlg); x.textContent = r.bad; x.hidden = false; return; }
  dlg.close(); say(`Applied for ${role.title}. The organisation will reply here.`);
});
