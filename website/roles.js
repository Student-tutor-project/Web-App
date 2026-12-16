// Volunteer page: pick short- or long-term roles, apply alone or as a group, log hours. Demo only: nothing is sent or saved.
let me = null;
try { me = JSON.parse(sessionStorage.getItem('profile') || 'null'); } catch { /* no profile */ }
const who = document.querySelector('[data-who]');
if (me?.name) { who.textContent = `Signed in as ${me.name}`; who.hidden = false; }
else document.querySelector('[data-first]').hidden = false;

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
  const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: 'Waiting for the organisation' });
  const note = document.createElement('span');
  if (way === 'Start a group') {
    const code = Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('');
    note.append('Group code ', Object.assign(document.createElement('strong'), { textContent: code }), '. Share it with your class or CCA.');
  } else note.textContent = way === 'On my own' ? 'The organisation replies to you in Messages.' : "You're in the group. The organisation answers all of you at once.";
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

/* Long term: show the roles that fit the number of terms you can give */
const terms = document.querySelector('.vterms');
terms?.addEventListener('change', () => {
  const n = Number(terms.querySelector('input:checked').value);
  const cards = [...document.querySelectorAll('.vcard[data-terms]')];
  cards.forEach((c) => { c.hidden = n > 0 && Number(c.dataset.terms) > n; });
  document.querySelector('.vterms__none').hidden = cards.some((c) => !c.hidden);
});

/* Invite code from an organisation: go straight to its chat in Messages */
const inv = document.querySelector('form.invite');
inv?.addEventListener('submit', (e) => {
  const box = inv.elements.join, code = box.value.trim().toUpperCase(), bad = !/^[A-Z0-9]{6}$/.test(code);
  inv.querySelector('.invite__err').hidden = !bad;
  box.toggleAttribute('aria-invalid', bad);
  if (bad) { e.preventDefault(); box.focus(); return; }
  box.value = code;
});
