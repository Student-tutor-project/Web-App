// Volunteer page: pick short- or long-term roles, apply alone or as a group. Demo only: nothing is sent or saved.
// A role closes when every place is taken (no waitlist) and reopens if someone leaves.
// "Your sessions" lists the student's upcoming sessions with a "Can't make it" button for each.
import { ME, cantMake, setCantMake, undoCantMake } from './absence.js';
import { consent, mayApply, askAgain, parentLink, onDay } from './consent.js';
import { isOnline, webLink, badge, joinLink } from './online.js';
let me = null;
try { me = JSON.parse(sessionStorage.getItem('profile') || 'null'); } catch { /* no profile */ }
const who = document.querySelector('[data-who]');
if (me?.name) { who.textContent = `Signed in as ${me.name}`; who.hidden = false; }
else document.querySelector('[data-first]').hidden = false;

/* Dates: every card lists the days it runs. A role posted on the organisation page in this tab shows first (demo only). */
const day = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (k, o) => day(k).toLocaleDateString('en-SG', o);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
let posted = [];
try { posted = JSON.parse(sessionStorage.getItem('posted') || '[]'); } catch { /* nothing posted in this tab */ }
posted.forEach((r) => {
  if (r?.dates?.[0]) {
    const [a, z] = [r.dates[0], r.dates.at(-1)];
    const short = r.weeks ? r.weeks <= 2 : (day(z) - day(a)) / 864e5 <= 14;
    const c = el('article', 'vcard is-new');
    // Demo: the student is first on every roster, so they show as accepted on a role posted in this tab.
    Object.assign(c.dataset, { role: r.title, at: r.at, dates: r.dates.join(','), time: r.time || '', mine: '', left: r.need, where: r.where || '', link: webLink(r.link) });
    const top = el('p', 'vcard__top'); top.append(el('span', '', r.where && !isOnline(r.where) ? `${r.at}, ${r.where}` : r.at), el('span', 'vcard__left', `${r.need} places left`));
    const head = el('div', 'vcard__title'), tile = el('p', 'tile');
    tile.setAttribute('aria-hidden', 'true');
    tile.append(el('small', '', r.dates.length > 1 ? `${r.dates.length} dates` : fmt(a, { weekday: 'short' })), fmt(a, { day: 'numeric', month: 'short' }));
    head.append(tile, el('h3', '', r.title));
    const dl = el('dl', 'vcard__dl');
    const span = r.dates.length > 1 ? `${fmt(a, { day: 'numeric', month: 'short' })} to ${fmt(z, { day: 'numeric', month: 'short' })}` : fmt(a, { weekday: 'long', day: 'numeric', month: 'short' });
    [['When', `${span}, ${r.time}`], ['Where', r.where], ['How long', r.weeks > 1 ? `${r.weeks} weeks, ${r.dates.length} sessions` : r.dates.length > 1 ? `${r.dates.length} sessions` : 'One session'], ['Children', r.kids], ['Subjects', r.subject]].filter(([, d]) => d).forEach(([t, d]) => { const w = el('div'); w.append(el('dt', '', t), el('dd', '', d)); dl.append(w); });
    const go = el('div', 'vcard__go'), b = el('button', 'btn btn--primary btn--small', 'Apply');
    b.type = 'button'; b.dataset.apply = '';
    go.append(b, el('span', 'vcard__age', 'Just posted by you (demo)'));
    c.append(top, head, dl, go);
    document.querySelector(short ? '#st-h' : '#lt-h').parentElement.querySelector('.vcol__sub').after(c);
  }
});

/* Online roles: a badge on the card, and a filter above the columns */
document.querySelectorAll('.vcard').forEach((c) => { if (isOnline(c.dataset.where)) c.querySelector('.vcard__left').before(badge()); });
const filter = document.querySelector('[data-filter]');
function sift() {
  const want = filter.querySelector(':checked').value;
  document.querySelectorAll('.vcol').forEach((col) => {
    const all = [...col.querySelectorAll('.vcard')];
    all.forEach((c) => { c.hidden = want !== 'all' && (want === 'online') !== isOnline(c.dataset.where); });
    const none = col.querySelector('.vcol__none');
    none.hidden = all.some((c) => !c.hidden);
    none.textContent = `No ${want === 'online' ? 'online' : 'in-person'} roles here right now.`;
  });
}
filter.addEventListener('change', sift);
sift(); // a reload can bring back the last choice

document.querySelectorAll('.vcard[data-dates]').forEach((c) => {
  const all = c.dataset.dates.split(',').filter(Boolean);
  if (all.length < 2) return;
  const box = el('div', 'vcard__dates'), ul = el('ul');
  box.append(el('p', '', `${all.length} dates`), ul);
  const chip = (k) => { const li = el('li'); li.append(el('small', '', fmt(k, { weekday: 'short' })), fmt(k, { day: 'numeric', month: 'short' })); return li; };
  all.slice(0, 5).forEach((k) => ul.append(chip(k)));
  if (all.length > 5) {
    const more = el('button', 'vcard__more', `+${all.length - 5} more`);
    more.type = 'button';
    more.setAttribute('aria-label', `Show all ${all.length} dates`);
    more.addEventListener('click', () => { more.parentElement.remove(); all.slice(5).forEach((k) => ul.append(chip(k))); });
    const li = el('li', 'vcard__moreli'); li.append(more); ul.append(li);
  }
  c.querySelector('.vcard__dl').after(box);
});

/* Under 18: applying stays locked until a parent agrees */
const okBox = document.querySelector('[data-ok18]');
if (me?.age === 'Under 18') {
  const c = consent(), s = c?.state, say = okBox.querySelector('p'), act = okBox.querySelector('div');
  const go = (text, href) => act.append(Object.assign(el('a', 'btn btn--quiet btn--small', text), { href }));
  const line = { sent: [`Waiting for ${c?.parent} to agree.`, 'You can apply once they do.'], agreed: [`${c?.by} agreed`, `on ${s === 'agreed' ? onDay(c) : ''}.`],
    declined: [`${c?.parent} said no.`, 'Talk to them, then ask again.'], withdrawn: [`${c?.parent} withdrew consent.`, 'Talk to them, then ask again.'] }[s] || ['A parent has to agree first.', 'Add their details to your sign-up.'];
  say.append(el('strong', '', line[0]), ` ${line[1]}`);
  if (s === 'sent' || s === 'agreed') go('See what they see (demo)', parentLink(c));
  else if (c) { const b = Object.assign(el('button', 'btn btn--primary btn--small', 'Ask again'), { type: 'button' }); b.addEventListener('click', () => { askAgain(); location.reload(); }); act.append(b); }
  else go('Add a parent', './volunteer.html');
  okBox.classList.toggle('is-ok', s === 'agreed'); okBox.hidden = false;
  if (!mayApply(me)) document.querySelectorAll('.vcard[data-mine]').forEach((x) => x.removeAttribute('data-mine'));
}

const dlg = document.querySelector('dialog.apply'), f = dlg.querySelector('form');
let card = null;

const depend = () => f.querySelectorAll('[data-if]').forEach((q) => {
  const [n, v] = q.dataset.if.split('=');
  q.hidden = f.querySelector(`[name=${n}]:checked`)?.value !== v;
});
f.addEventListener('change', (e) => { depend(); const q = e.target.closest('.q'); if (q) err(q, false); });

const err = (q, on) => {
  let e = q.querySelector('.q__err');
  if (!e) { e = Object.assign(document.createElement('p'), { className: 'q__err' }); q.append(e); }
  e.textContent = on ? q.dataset.need : ''; e.hidden = !on;
};

document.querySelectorAll('[data-apply]').forEach((b) => b.addEventListener('click', () => {
  if (!me) { location.href = './volunteer.html'; return; }
  if (!mayApply(me)) { okBox.scrollIntoView({ block: 'center' }); okBox.focus({ preventScroll: true }); return; }
  card = b.closest('.vcard');
  dlg.querySelector('[data-title]').textContent = card.dataset.role;
  dlg.querySelector('[data-at]').textContent = card.dataset.at;
  f.reset(); depend(); f.querySelectorAll('.q').forEach((q) => err(q, false));
  dlg.showModal();
}));
dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());

f.addEventListener('submit', (e) => {
  e.preventDefault();
  const bad = [...f.querySelectorAll('.q')].filter((q) => !q.hidden).find((q) => {
    const x = [...q.querySelectorAll('input')];
    const ok = /radio|checkbox/.test(x[0].type) ? x.some((i) => i.checked) : x[0].value.trim();
    err(q, !ok); return !ok;
  });
  if (bad) return bad.querySelector('input').focus();
  const way = f.elements.group.value;
  const go = card.querySelector('.vcard__go');
  if (+card.dataset.left === 0) { dlg.close(); return label(card); } // filled while the form was open
  card.dataset.left = +card.dataset.left - 1; // applying holds a place; a decline or leaving gives it back
  const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: 'Waiting for the centre' });
  const note = document.createElement('span');
  if (way === 'Start a group') {
    const code = Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('');
    note.append('Group code ', Object.assign(document.createElement('strong'), { textContent: code }), '. Share it with your class or CCA.');
  } else note.textContent = way === 'On my own' ? 'The centre replies to you here.' : "You're in the group. The centre answers all of you at once.";
  const leave = Object.assign(el('button', 'link-btn', 'Leave this role'), { type: 'button' });
  leave.addEventListener('click', () => {
    card.dataset.left = +card.dataset.left + 1;
    card.classList.remove('is-applied'); go.replaceChildren(...card.orig); label(card);
    go.querySelector('[data-apply]')?.focus();
  });
  go.replaceChildren(tag, note, leave);
  card.classList.add('is-applied'); label(card);
  dlg.close();
  tag.setAttribute('tabindex', '-1'); tag.focus();
});

/* Places left: "N places left", or "Full" with Apply closed until someone leaves. */
function label(c) {
  const n = +c.dataset.left, top = c.querySelector('.vcard__left'), go = c.querySelector('.vcard__go');
  top.textContent = n ? `${n} place${n === 1 ? '' : 's'} left` : 'Full';
  top.classList.toggle('is-full', !n);
  if (c.classList.contains('is-applied') || c.hasAttribute('data-mine')) return;
  c.classList.toggle('is-full', !n);
  if (!n) go.replaceChildren(el('span', 'tag tag--full', 'Closed'), el('span', '', 'All places are taken. It reopens if someone drops out.'));
  else if (go.querySelector('.tag--full')) go.replaceChildren(...c.orig);
}
document.querySelectorAll('.vcard').forEach((c) => {
  const go = c.querySelector('.vcard__go');
  c.orig = [...go.childNodes];
  if (c.dataset.left == null) c.dataset.left = parseInt(c.querySelector('.vcard__left').textContent, 10) || 0;
  if (c.hasAttribute('data-mine')) {
    go.replaceChildren(el('span', 'tag', "You're in"), el('span', '', c.classList.contains('is-new') ? 'Just posted by you (demo). See Your sessions below.' : 'Accepted. See Your sessions below.'));
    c.classList.add('is-applied');
  }
  label(c);
});

/* Your sessions: next upcoming dates of roles the student is accepted on. */
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const sess = document.querySelector('[data-sessions]'), slist = document.querySelector('[data-sesslist]');
const cdlg = document.querySelector('dialog[data-cant]'), cform = cdlg.querySelector('form');
let pick = null;
function sessions() {
  const all = [...document.querySelectorAll('.vcard[data-mine]')].flatMap((c) => c.dataset.dates.split(',').filter((k) => k && k >= today)
    .map((k) => ({ k, title: c.dataset.role, org: c.dataset.at.split(',')[0], time: c.dataset.time, where: c.dataset.where, link: c.dataset.link }))).sort((a, b) => a.k.localeCompare(b.k)).slice(0, 6);
  sess.hidden = !me || !all.length;
  slist.replaceChildren(...all.map((x) => {
    const li = el('li', 'vsess__row'), tile = el('p', 'tile');
    tile.setAttribute('aria-hidden', 'true');
    tile.append(el('small', '', fmt(x.k, { weekday: 'short' })), fmt(x.k, { day: 'numeric', month: 'short' }));
    const info = el('div', 'vsess__info');
    info.append(el('strong', '', x.title), el('span', '', `${fmt(x.k, { weekday: 'long', day: 'numeric', month: 'short' })}${x.time ? `, ${x.time}` : ''}`), el('span', '', isOnline(x.where) ? `${x.org}. ${x.where}` : x.org));
    if (webLink(x.link)) info.lastChild.append(' ', joinLink(x.link, x.title));
    const act = el('div', 'vsess__act'), said = cantMake(x.title, x.k)[ME];
    if (said) {
      const undo = Object.assign(el('button', 'link-btn', 'Undo'), { type: 'button' });
      undo.setAttribute('aria-label', `Undo can't make it for ${x.title} on ${fmt(x.k, { day: 'numeric', month: 'short' })}`);
      undo.addEventListener('click', () => { undoCantMake(x.title, x.k, ME); sessions(); [...slist.querySelectorAll('[data-k]')].find((n) => n.dataset.k === `${x.title}|${x.k}`)?.focus(); });
      act.append(el('span', 'tag tag--out', "Can't make it"), el('span', 'vsess__said', `${x.org} has been told${said.why ? `: "${said.why}"` : '.'}`), undo);
      li.classList.add('is-out');
    } else {
      const b = Object.assign(el('button', 'btn btn--quiet btn--small', "Can't make it"), { type: 'button' });
      b.dataset.k = `${x.title}|${x.k}`;
      b.setAttribute('aria-label', `Can't make it to ${x.title} on ${fmt(x.k, { weekday: 'long', day: 'numeric', month: 'short' })}`);
      b.addEventListener('click', () => {
        pick = x; cform.reset();
        cdlg.querySelector('[data-cwhen]').textContent = `${x.title}, ${fmt(x.k, { weekday: 'long', day: 'numeric', month: 'short' })}`;
        cdlg.querySelector('[data-corg]').textContent = x.org;
        cdlg.showModal();
      });
      act.append(b);
    }
    li.append(tile, info, act);
    return li;
  }));
}
cdlg.querySelector('[data-ccancel]').addEventListener('click', () => cdlg.close());
cform.addEventListener('submit', (e) => {
  e.preventDefault();
  setCantMake(pick.title, pick.k, ME, cform.elements.why.value);
  cdlg.close(); sessions();
  slist.querySelector('.is-out .link-btn')?.focus();
});
sessions();
