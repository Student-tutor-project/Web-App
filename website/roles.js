// Volunteer page: pick short- or long-term roles, apply alone or as a group. Demo only: nothing is sent or saved.
// A full role takes a waitlist. "Your sign-ups" (signups.js) shows each request and its status.
import { ME, cantMake, setCantMake, undoCantMake } from './absence.js';
import { show, isLate } from './signups.js?v=1';
import { formOf, mayStart } from './consent.js';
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
    Object.assign(c.dataset, { role: r.title, at: r.at, dates: r.dates.join(','), time: r.time || '', mine: '', left: r.need });
    const top = el('p', 'vcard__top'); top.append(el('span', '', r.where ? `${r.at}, ${r.where}` : r.at), el('span', 'vcard__left', `${r.need} places left`));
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

/* Under 18: anyone can apply, but nobody starts until the organisation approves their signed consent form */
const okBox = document.querySelector('[data-ok18]');
if (me?.age === 'Under 18') {
  const s = formOf('me').state;
  const [head, rest, link] = { signed: ['Your consent form is in.', 'You can start once the organisation approves it.', 'Open Messages'], approved: ['Your consent form is approved.', 'You can start.', ''],
    returned: ['Your consent form was sent back.', 'Upload a new signed copy in Messages.', 'Open Messages'] }[s] || ['A parent needs to sign a consent form before you start.', 'The organisation sends it to you in Messages. You can apply now.', 'Open Messages'];
  okBox.querySelector('p').append(el('strong', '', head), ` ${rest}`);
  if (link) okBox.querySelector('div').append(Object.assign(el('a', 'btn btn--quiet btn--small', link), { href: './chat.html' }));
  okBox.classList.toggle('is-ok', s === 'approved'); okBox.hidden = false;
}
const cleared = mayStart(me);

const dlg = document.querySelector('dialog.apply:not([data-liveapply])'), f = dlg.querySelector('form');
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

document.querySelectorAll('[data-apply]').forEach((b) => b.addEventListener('click', () => askFor(b.closest('.vcard'))));
function askFor(c) {
  if (!me) { location.href = './volunteer.html'; return; }
  card = c;
  dlg.querySelector('[data-title]').textContent = card.dataset.role;
  dlg.querySelector('[data-at]').textContent = card.dataset.at;
  f.reset(); depend(); f.querySelectorAll('.q').forEach((q) => err(q, false));
  dlg.showModal();
}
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
  const code = way === 'Start a group' ? Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('') : '';
  keep(card, { way, code });
  dlg.close();
  refresh();
  const tag = card.querySelector('.su__pill');
  tag.setAttribute('tabindex', '-1'); tag.focus();
});

/* Applications, drop-outs and the organisation's demo decisions stay in this tab. */
const load = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || '{}'); } catch { return {}; } };
const save = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* demo only */ } };
const keyOf = (c) => `${c.dataset.at}|${c.dataset.role}`;
function keep(c, how) {
  const all = load('applied'), gone = load('dropped'), k = keyOf(c);
  if (how) { all[k] = how; delete gone[k]; save('dropped', gone); } else delete all[k];
  save('applied', all);
}
/* approved | pending | waitlisted | declined | dropped, or '' when the student hasn't asked */
function statusOf(c) {
  const k = keyOf(c);
  if (load('dropped')[k]) return 'dropped';
  const asked = load('applied')[k], said = load('decisions')[`${c.dataset.role}|${ME}`];
  const seeded = c.hasAttribute('data-seeded') && !asked;
  if (!asked && !seeded) return '';
  if (said && said !== 'waiting') return said;
  if (seeded && !said) return 'approved';
  return +c.dataset.left > 0 ? 'pending' : 'waitlisted';
}

/* One card per role: its places, and either Apply, Join waitlist or where the request stands. */
function label(c) {
  const n = +c.dataset.left, top = c.querySelector('.vcard__left'), go = c.querySelector('.vcard__go'), s = statusOf(c);
  top.textContent = n ? `${n} place${n === 1 ? '' : 's'} left` : 'Full';
  top.classList.toggle('is-full', !n);
  const asked = !!s && s !== 'dropped';
  c.classList.toggle('is-applied', asked);
  c.classList.toggle('is-full', !n && !asked);
  if (asked) {
    const how = load('applied')[keyOf(c)];
    go.replaceChildren(el('span', `su__pill su__pill--${s}`, { approved: 'Approved', pending: 'Pending', waitlisted: 'Waitlisted', declined: 'Not this time' }[s]),
      Object.assign(el('a', 'link-btn', 'See your sign-ups'), { href: '#signups' }));
    if (how?.way === 'Start a group') go.append(el('span', 'vcard__code', `Group code ${how.code}. Share it with your class or CCA.`));
  } else {
    go.replaceChildren(...c.orig);
    const b = go.querySelector('[data-apply]');
    if (b) b.textContent = n ? 'Apply' : 'Join waitlist';
  }
}

/* Your sign-ups */
function item(c) {
  const at = c.dataset.at.split(',')[0], dates = c.dataset.dates.split(',').filter(Boolean);
  const text = c.dataset.time || c.querySelector('.vcard__dl dd').textContent;
  const m = /(\d+)(?:[.:](\d+))?\s*(am|pm)?\s*to\s*(\d+)(?:[.:]\d+)?\s*(am|pm)/.exec(text);
  const hour = m ? (+m[1] % 12) + ((m[3] || m[5]) === 'pm' ? 12 : 0) : 0;
  const start = m ? `${String(hour).padStart(2, '0')}:${m[2] || '00'}` : '00:00';
  const status = statusOf(c);
  return { key: keyOf(c), card: c, title: c.dataset.role, org: at, dates, start, time: m ? m[0] : '', status, mine: true,
    away: dates.filter((k) => cantMake(c.dataset.role, k)[ME]),
    note: status === 'approved' && !cleared ? 'Send your signed consent form before you start.' : '' };
}
function refresh() {
  cards.forEach(label);
  const items = me ? cards.filter((c) => statusOf(c)).map(item).filter((x) => x.dates.some((k) => k >= today)) : [];
  show(items, actions, !!me);
}
const actions = {
  cancel(x) { keep(x.card, null); refresh(); },
  leave(x) {
    const late = isLate(x), c = x.card;
    const gone = load('dropped'); gone[x.key] = { late }; save('dropped', gone);
    keep(c, null);
    if (!late) c.dataset.left = +c.dataset.left + 1;
    refresh();
  },
  away(x, date, on, why) { if (on) setCantMake(x.title, date, ME, why); else undoCantMake(x.title, date, ME); refresh(); },
};

const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const cards = [...document.querySelectorAll('.vcard')];
cards.forEach((c) => {
  const go = c.querySelector('.vcard__go');
  c.orig = [...go.childNodes];
  if (c.dataset.left == null) c.dataset.left = parseInt(c.querySelector('.vcard__left').textContent, 10) || 0;
  if (c.hasAttribute('data-mine')) {
    c.setAttribute('data-seeded', '');
    if (!go.querySelector('[data-apply]')) { // a role just posted in this tab: give it an Apply button for after you leave it
      const b = Object.assign(el('button', 'btn btn--primary btn--small', 'Apply'), { type: 'button' }); b.dataset.apply = ''; b.addEventListener('click', () => askFor(c)); c.orig = [b];
    }
  }
});
refresh();
