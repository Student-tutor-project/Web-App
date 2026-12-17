// Volunteer page: pick short- or long-term roles, apply alone or as a group, log hours. Demo only: nothing is sent or saved.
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
    Object.assign(c.dataset, { role: r.title, at: r.at, dates: r.dates.join(',') });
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

const dlg = document.querySelector('dialog.apply'), f = dlg.querySelector('form');
const log = document.querySelector('.log'), roleSel = log.elements.role;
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
  const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: 'Waiting for the centre' });
  const note = document.createElement('span');
  if (way === 'Start a group') {
    const code = Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('');
    note.append('Group code ', Object.assign(document.createElement('strong'), { textContent: code }), '. Share it with your class or CCA.');
  } else note.textContent = way === 'On my own' ? 'The centre replies to you here.' : "You're in the group. The centre answers all of you at once.";
  go.replaceChildren(tag, note);
  card.classList.add('is-applied');
  roleSel.append(new Option(card.dataset.role));
  log.hidden = false; document.querySelector('[data-none]').hidden = true;
  dlg.close();
  tag.setAttribute('tabindex', '-1'); tag.focus();
});

log.addEventListener('submit', (e) => {
  e.preventDefault();
  const date = log.elements.date, hours = log.elements.hours;
  if (!date.value) { date.setAttribute('aria-invalid', 'true'); return date.focus(); }
  date.removeAttribute('aria-invalid');
  const day = new Date(date.value).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' });
  const li = document.createElement('li');
  li.append(Object.assign(document.createElement('span'), { textContent: `${roleSel.value}, ${day}, ${hours.value} h` }), Object.assign(document.createElement('em'), { textContent: 'Not confirmed' }));
  document.querySelector('.log__list').prepend(li);
  log.reset();
});
