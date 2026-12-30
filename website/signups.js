// "Your sign-ups" on the Volunteer page: every role you asked to join, its dates, its status and "Can't make it".
// Used by the demo (roles.js) and by signed-in students (roles-live.js); they supply the items and the actions.
// item: { key, title, org, dates:[iso], start:'HH:MM', time:'3 pm to 5 pm', status, away:[iso], mine, group, note }
// status: approved | pending | waitlisted | declined | dropped
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
const button = (text, cls, fn) => { const b = Object.assign(el('button', cls, text), { type: 'button' }); b.addEventListener('click', () => fn(b)); return b; };
const day = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (k, o = { weekday: 'short', day: 'numeric', month: 'short' }) => day(k).toLocaleDateString('en-SG', o);
const startsAt = (k, hm) => Date.parse(`${k}T${hm || '00:00'}:00+08:00`);
export const upcoming = (x) => x.dates.filter((k) => startsAt(k, x.start) > Date.now());
/** Less than 24 hours before the next session: nobody is found to replace a drop-out for it. */
export const isLate = (x) => upcoming(x).length > 0 && startsAt(upcoming(x)[0], x.start) - Date.now() < 864e5;

const LABEL = { approved: 'Approved', pending: 'Pending', waitlisted: 'Waitlisted', declined: 'Not this time', dropped: 'You left' };
const HINT = {
  pending: 'The organisation is choosing. Check back here.',
  waitlisted: "It's full for now. The organisation can still pick you if a place opens.",
  declined: 'The organisation chose other volunteers.',
};

const box = document.querySelector('[data-signups]'), list = box.querySelector('ul');
const dlg = document.querySelector('dialog[data-cant]'), form = dlg.querySelector('form');
const fail = form.querySelector('.q__err'), note = form.querySelector('[data-cnote]');
let pick = null, act = null, next = '', canLeave = false;

export function show(items, actions, show_ = true) {
  act = actions;
  box.hidden = !show_;
  box.querySelector('[data-none]').hidden = !!items.length;
  const order = { approved: 0, pending: 1, waitlisted: 2, declined: 3, dropped: 4 };
  const rows = [...items].sort((a, b) => order[a.status] - order[b.status] || (upcoming(a)[0] || '9').localeCompare(upcoming(b)[0] || '9'));
  list.hidden = !rows.length;
  list.replaceChildren(...rows.map(row));
}

function row(x) {
  const up = upcoming(x), first = up[0] || x.dates.at(-1), away = x.away.filter((k) => up.includes(k));
  const li = el('li', `vsess__row su--${x.status}`), tile = el('p', 'tile'), info = el('div', 'vsess__info'), side = el('div', 'vsess__act');
  tile.setAttribute('aria-hidden', 'true');
  tile.append(el('small', '', fmt(first, { weekday: 'short' })), fmt(first, { day: 'numeric', month: 'short' }));
  const more = up.length > 1 ? `, then ${up.length - 1} more date${up.length > 2 ? 's' : ''}` : '';
  const head = el('div');
  head.append(el('strong', '', x.title), el('span', `su__pill su__pill--${x.status}`, LABEL[x.status]));
  info.append(head, el('span', '', `${fmt(first)}${x.time ? `, ${x.time}` : ''}${more}`), el('span', '', x.group ? `${x.org}. With ${x.group}` : x.org));
  if (HINT[x.status]) info.append(el('span', 'su__hint', HINT[x.status]));
  if (x.note) info.append(el('span', 'su__hint', x.note));
  away.forEach((k) => {
    const p = el('span', 'su__away', `Not going on ${fmt(k)}. ${x.org} has been told. `);
    p.append(button('Undo', 'link-btn', (b) => run(b, () => act.away(x, k, false))));
    p.lastChild.setAttribute('aria-label', `Undo, I can go to ${x.title} on ${fmt(k)}`);
    info.append(p);
  });
  if (x.status === 'approved' && up.length && (up.some((k) => !away.includes(k)) || x.mine)) {
    const b = button("Can't make it", 'btn btn--quiet btn--small', () => open(x));
    b.setAttribute('aria-label', `Can't make it: ${x.title}`);
    side.append(b);
  } else if (/pending|waitlisted/.test(x.status) && x.mine) {
    const b = button('Cancel request', 'link-btn', (btn) => { if (confirm(`Cancel your request for ${x.title}?${x.group ? ' This takes your whole group out.' : ''}`)) run(btn, () => act.cancel(x)); });
    b.setAttribute('aria-label', `Cancel request: ${x.title}`);
    side.append(b);
  }
  li.append(tile, info, side);
  return li;
}

async function run(btn, fn) {
  btn.disabled = true;
  const bad = await fn();
  btn.disabled = false;
  if (bad) { const p = box.querySelector('[data-bad]'); p.textContent = bad; p.hidden = false; }
  else box.querySelector('[data-bad]').hidden = true;
  return bad;
}

/* The one "Can't make it" box: miss the next session, or leave the role */
const choice = () => form.querySelector('[name=how]:checked').value;
function open(x) {
  pick = x; form.reset(); fail.hidden = true;
  const up = upcoming(x);
  next = up.find((k) => !x.away.includes(k)) || '';
  canLeave = x.mine;
  const session = up.length > 1 || !canLeave; // a one-off has nothing to keep a place for
  const how = form.querySelector('[data-how]');
  form.querySelector('[data-ctitle]').textContent = x.title;
  form.querySelector('[data-cone]').textContent = next ? `Only miss ${fmt(next)}` : '';
  const [one, all] = how.querySelectorAll('input');
  one.closest('label').hidden = !(session && next);
  all.closest('label').hidden = !canLeave;
  (session && next ? one : all).checked = true;
  how.hidden = !(session && next && canLeave);
  form.querySelector('[data-cwhole]').textContent = x.group ? 'Leave the role (takes your whole group out)' : 'Leave the role';
  explain();
  dlg.showModal();
}
function explain() {
  const leave = choice() === 'all', k = leave ? upcoming(pick)[0] : next;
  const late = startsAt(k, pick.start) - Date.now() < 864e5;
  note.textContent = leave
    ? (late ? `It's less than 24 hours before ${fmt(k)}, so nobody will replace you for it. Please also call ${pick.org}.`
      : 'Your place opens up for another student.')
    : `You keep your place. You get no hours for that day.${late ? ` It's short notice, so please also call ${pick.org}.` : ''}`;
  note.classList.toggle('is-late', late);
  form.querySelector('[type=submit]').textContent = leave ? 'Leave the role' : 'Tell the organisation';
}
form.addEventListener('change', explain);
form.querySelector('[data-ccancel]').addEventListener('click', () => dlg.close());
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const why = form.elements.why.value, btn = form.querySelector('[type=submit]');
  btn.disabled = true;
  const bad = choice() === 'all' ? await act.leave(pick, why) : await act.away(pick, next, true, why);
  btn.disabled = false;
  if (bad) { fail.textContent = bad; fail.hidden = false; return; }
  dlg.close();
  document.querySelector('#su-h').focus();
});
