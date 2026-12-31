// Step-by-step sign-up. Demo: answers stay in this tab and are never sent or saved.
const form = document.querySelector('form.join__form');
let steps = [...form.querySelectorAll('.step')].filter((s) => !('skip' in s.dataset)), bars = [...form.querySelectorAll('.bars i')];
bars.splice(steps.length).forEach((b) => b.remove());
const where = form.querySelector('.where'), review = steps.at(-1);
let at = 0, editing = false;
const kept = form.querySelector('.kept');

const inputs = (q) => [...q.querySelectorAll('input')];
const answer = (q) => {
  const f = inputs(q);
  if (f[0].type === 'file') return q.querySelector('.up').kept.map((k) => k.file.name).join(', ');
  if (/radio|checkbox/.test(f[0].type)) return f.filter((x) => x.checked).map((x) => x.value).join(', ');
  return f[0].value.trim();
};
const fault = (q) => {
  const v = answer(q), f = inputs(q)[0];
  if (!v) return q.dataset.need || '';
  if (f.name === 'birthyear') { const y = new Date().getFullYear(); if (!/^\d{4}$/.test(v) || +v < y - 99 || +v > y) return 'Enter a year like 2010.'; if (y - v < 13) return 'You need to be 13 or older to volunteer.'; }
  if (f.type === 'tel' && !/^(\+?65)?[3689]\d{7}$/.test(v.replace(/[\s-]/g, ''))) return 'Enter an 8-digit Singapore number, like 9123 4567.';
  if (f.type === 'password' && v.length < f.minLength) return `Use at least ${f.minLength} characters.`;
  if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter an email address like name@example.com.';
  return '';
};
const mark = (q, msg) => {
  let p = q.querySelector(':scope>.q__err');
  if (!msg) {
    p?.remove();
    inputs(q).forEach((x) => { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
    return;
  }
  if (!p) {
    p = Object.assign(document.createElement('p'), { className: 'q__err', id: `err-${inputs(q)[0].name || q.querySelector('.up').dataset.up}` });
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
  const levels = [...form.querySelectorAll('[name=level]:checked')].map((x) => x.dataset.group || x.value);
  form.querySelectorAll('.opt[data-for]').forEach((o) => {
    o.hidden = !!levels.length && !o.dataset.for.split('|').some((g) => levels.includes(g));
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
  if (q?.querySelector(':scope>.q__err')) mark(q, fault(q));
});
/* Real accounts skip the photo and report card step (volunteer-live.js) */
form.addEventListener('stepschange', () => { steps = steps.filter((s) => !('skip' in s.dataset)); bars.splice(steps.length).forEach((b) => b.remove()); show(at, false); });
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
  const done = document.querySelector('.join__done');
  form.hidden = true;
  done.hidden = false;
  scrollTo({ top: 0 });
  const pick = (n) => [...form.querySelectorAll(`[name=${n}]:checked`)].map((x) => x.value).join(', ');
  const docs = !!form.querySelector('[data-docs]') && steps.some((s) => 'docs' in s.dataset);
  const me = { name: form.elements.name.value.trim().split(/\s+/)[0], level: pick('mylevel'), kids: pick('level'), subjects: pick('subjects'), age: pick('age'), ...(docs && { report: 'checking' }) };
  if (form.querySelector('[name=mylevel]')) try { sessionStorage.setItem('profile', JSON.stringify(me)); } catch { /* demo only */ }
  showProfile(me);
  done.querySelector('h2').focus();
});
function showProfile(me) {
  const prof = document.querySelector('.join__done [data-profile]');
  if (prof) prof.replaceChildren(...[['Name', me.name], ['Your level', me.level], ['Can teach', me.kids], ['Subjects', me.subjects], ['Age', me.age], ['Report card', me.report === 'ok' ? 'Checked' : me.report ? 'Being checked' : '']].filter(([, v]) => v).map(([k, v]) => {
    const d = document.createElement('div'); d.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })); return d;
  }));
}

depend(); fit();
show(0, false);
/* Already signed up in this tab: volunteer.html#work opens on the choice */
try {
  const me = location.hash === '#work' && form.querySelector('[name=mylevel]') && JSON.parse(sessionStorage.getItem('profile') || 'null');
  if (me) { form.hidden = true; document.querySelector('.join__done').hidden = false; showProfile(me); }
} catch { /* sign up as usual */ }
