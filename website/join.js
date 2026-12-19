// Step-by-step sign-up. Demo: answers stay in this tab and are never sent or saved.
import { askParent, clearConsent, parentLink } from './consent.js';
const form = document.querySelector('form.join__form');
const steps = [...form.querySelectorAll('.step')], bars = [...form.querySelectorAll('.bars i')];
const where = form.querySelector('.where'), review = steps.at(-1);
let at = 0, editing = false;
const kept = form.querySelector('.kept');

const inputs = (q) => [...q.querySelectorAll('input')];
const answer = (q) => {
  const f = inputs(q);
  if (/radio|checkbox/.test(f[0].type)) return f.filter((x) => x.checked).map((x) => x.value).join(', ');
  return f[0].value.trim();
};
const fault = (q) => {
  const v = answer(q), f = inputs(q)[0];
  if (!v) return q.dataset.need || '';
  if (f.type === 'tel' && !/^(\+?65)?[3689]\d{7}$/.test(v.replace(/[\s-]/g, ''))) return 'Enter an 8-digit Singapore number, like 9123 4567.';
  if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter an email address like name@example.com.';
  if (f.name === 'pemail' && v.toLowerCase() === form.elements.email.value.trim().toLowerCase()) return "Use your parent or guardian's email, not yours.";
  return '';
};
const mark = (q, msg) => {
  let p = q.querySelector('.q__err');
  if (!msg) {
    p?.remove();
    inputs(q).forEach((x) => { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
    return;
  }
  if (!p) {
    p = Object.assign(document.createElement('p'), { className: 'q__err', id: `err-${inputs(q)[0].name}` });
    q.append(p);
  }
  p.textContent = msg;
  inputs(q).forEach((x) => { x.setAttribute('aria-invalid', 'true'); x.setAttribute('aria-describedby', p.id); });
};

/* Questions that only apply to some answers */
const depend = () => form.querySelectorAll('.q[data-if]').forEach((q) => {
  const [name, want] = q.dataset.if.split('=');
  q.hidden = ![...form.querySelectorAll(`[name=${name}]:checked`)].some((x) => want.split('|').includes(x.value));
  if (q.hidden) mark(q, '');
});
const fit = () => {
  const level = form.querySelector('[name=level]:checked')?.value;
  form.querySelectorAll('.opt[data-for]').forEach((o) => {
    o.hidden = !!level && !o.dataset.for.split('|').includes(level);
    if (o.hidden) o.querySelector('input').checked = false;
  });
};
const open = (i) => [...steps[i].querySelectorAll('.q')].filter((q) => !q.hidden);
const firstBad = (i) => open(i).filter((q) => { const m = fault(q); mark(q, m); return m; })[0];

const summarise = () => {
  const dl = review.querySelector('.sum');
  dl.replaceChildren();
  steps.slice(0, -1).forEach((s, i) => open(i).filter((q) => q.dataset.name).forEach((q) => {
    const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const b = Object.assign(make('button', 'Change'), { type: 'button', className: 'link-btn' });
    b.setAttribute('aria-label', `Change ${q.dataset.name.toLowerCase()}`);
    b.addEventListener('click', () => { editing = true; show(i); inputs(q)[0].focus(); });
    const row = document.createElement('div');
    row.append(make('dt', q.dataset.name), make('dd', inputs(q)[0].type === 'password' ? '••••••••' : answer(q) || 'Not answered'), b);
    dl.append(row);
  }));
  document.dispatchEvent(new CustomEvent('summarise', { detail: { dl, edit: (i) => { editing = true; show(i); } } }));
};

function show(i, focus = true) {
  at = i;
  if (steps[i] === review) { editing = false; summarise(); }
  steps.forEach((s, n) => { s.hidden = n !== i; });
  bars.forEach((b, n) => b.classList.toggle('is-on', n <= i));
  where.textContent = `Step ${i + 1} of ${steps.length}`;
  const first = open(0).filter((q) => inputs(q)[0].type !== 'password').map(answer).filter(Boolean).join(', ');
  kept.hidden = i !== 1 || !first;
  kept.querySelector('p').textContent = first;
  const next = steps[i].querySelector('[data-next]');
  if (next) next.textContent = editing ? 'Save change' : 'Continue';
  if (!focus) return;
  scrollTo({ top: Math.max(0, form.getBoundingClientRect().top + scrollY - 88) });
  steps[i].querySelector('h2').focus({ preventScroll: true });
}

form.addEventListener('input', (e) => {
  depend(); fit();
  const q = e.target.closest('.q');
  if (q?.querySelector('.q__err')) mark(q, fault(q));
});
form.addEventListener('click', (e) => {
  if (!e.target.closest('[data-back]')) return;
  editing = false;
  show(at - 1);
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (steps[at] !== review) {
    const bad = firstBad(at);
    if (bad) return bad.querySelector('input:not([type=hidden]), button').focus();
    return show(editing ? steps.length - 1 : at + 1);
  }
  try { sessionStorage.removeItem('seat'); } catch { /* ignore */ }
  const done = document.querySelector('.join__done');
  form.hidden = true;
  done.hidden = false;
  scrollTo({ top: 0 });
  const way = form.querySelector('[name=group]:checked')?.value;
  done.querySelectorAll('[data-show]').forEach((p) => { p.hidden = p.dataset.show !== way; });
  const code = done.querySelector('[data-code]');
  if (code) code.textContent = Array.from({ length: 6 }, (_, i) => (i < 3 ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '23456789')[Math.floor(Math.random() * (i < 3 ? 24 : 8))]).join('');
  const pick = (n) => [...form.querySelectorAll(`[name=${n}]:checked`)].map((x) => x.value).join(', ');
  const me = { name: form.elements.name.value.trim().split(/\s+/)[0], level: pick('mylevel'), kids: pick('level'), subjects: pick('subjects'), age: pick('age') };
  if (form.querySelector('[name=mylevel]')) try { sessionStorage.setItem('profile', JSON.stringify(me)); } catch { /* demo only */ }
  if (form.elements.pname) {
    const young = me.age === 'Under 18';
    if (young) {
      const c = askParent(me.name, form.elements.pname.value.trim(), form.elements.pemail.value.trim());
      done.querySelector('[data-pname]').textContent = c.parent;
      done.querySelector('[data-plink]').href = parentLink(c);
    } else clearConsent();
    done.querySelectorAll('[data-next18],[data-plink]').forEach((n) => { n.hidden = !young; });
    done.querySelectorAll('[data-nextall],[data-home]').forEach((n) => { n.hidden = young; });
  }
  const prof = done.querySelector('[data-profile]');
  if (prof) prof.replaceChildren(...[['Name', me.name], ['Your level', me.level], ['Children', me.kids], ['Subjects', me.subjects], ['Age', me.age]].map(([k, v]) => {
    const d = document.createElement('div'); d.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })); return d;
  }));
  done.querySelector('h2').focus();
});

/* After sign-up: apply for a role, and log hours for the centre to confirm (demo only) */
document.querySelectorAll('[data-apply]').forEach((b) => b.addEventListener('click', () => {
  b.textContent = 'Waiting for the centre'; b.disabled = true;
}));
const log = document.querySelector('.log');
log?.addEventListener('submit', (e) => {
  e.preventDefault();
  const date = log.elements.date, hours = log.elements.hours;
  if (!date.value) { date.setAttribute('aria-invalid', 'true'); return date.focus(); }
  date.removeAttribute('aria-invalid');
  const day = new Date(date.value).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' });
  const li = document.createElement('li');
  li.append(Object.assign(document.createElement('span'), { textContent: `${log.elements.role.value}, ${day}, ${hours.value} h` }), Object.assign(document.createElement('em'), { textContent: 'Not confirmed' }));
  document.querySelector('.log__list').prepend(li);
  li.title = 'Logged. The centre confirms it, then it counts towards your VIA hours.';
  log.reset();
});

/* Carry over the seat picked in the room, so only contact details are left */
let begin = 0;
try {
  const seat = JSON.parse(sessionStorage.getItem('seat') || 'null');
  if (seat && location.pathname.includes(seat.page)) {
    Object.entries(seat.answers).forEach(([name, value]) => {
      const box = [...form.querySelectorAll(`[name="${name}"]`)].find((x) => x.value === value);
      if (box) box.checked = true;
    });
    if (open(0).every((q) => !fault(q))) begin = 1;
  }
} catch { /* nothing carried over: start from the first question */ }
depend(); fit();
show(begin, false);
