// A tutor's profile as parents see it: average rating, lessons taught, attendance rate, experience and reviews.
// Demo: Daniel and Mei Ling are samples. Ratings left in this tab are added to them.
// Fair by design: only a parent who had a lesson can rate, one rating per booking, and the average waits for 3 ratings.
import { contactProblem } from './chat-filter.js';
import { el, btn, load, change, title, keyOf, sheet } from './tuition.js?v=1';

export const STRENGTHS = ['Patient', 'Explains clearly', 'Well prepared', 'On time', 'Encouraging', 'Good listener'];
const WORDS = ['', 'Poor', 'Not great', 'Okay', 'Good', 'Great'];
const NEED = 3;   // ratings before an average shows

const TUTORS = {
  Daniel: {
    since: 'August 2026', about: 'I explain with drawings first, then we try questions together. I send a short recap after every lesson.',
    free: 'Weekday evenings and Saturdays', speaks: 'English and Mandarin', taught: 23, missed: 1, stars: [5, 5, 4, 5, 5, 4, 5, 5, 5],
    lessons: [['Primary Maths', 'Primary 4 to 6, 3 families', '14 lessons'], ['Lower secondary Science', 'Secondary 1 and 2, 2 families', '9 lessons']],
    volunteer: [['Homework club helpers', 'Kampong Ubi Community Club', '18 hours']],
    praise: { Patient: 6, 'Explains clearly': 5, 'Well prepared': 3 },
    reviews: [[5, 'Parent, Primary 5', 'December 2026', 'My son finally gets fractions. Daniel never rushes.'], [4, 'Parent, Secondary 1', 'November 2026', 'Good lessons. Started five minutes late once.']],
  },
  'Mei Ling': {
    since: 'June 2026', about: 'I go slowly and check that each step makes sense before we move on. Good for students who are nervous about exams.',
    free: 'Weekends and Wednesday nights', speaks: 'English and Mandarin', taught: 41, missed: 3, stars: [5, 4, 5, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 5],
    lessons: [['Secondary Science', 'Secondary 2 to 4, 4 families', '26 lessons'], ['Primary English', 'Primary 3 to 5, 2 families', '15 lessons']],
    volunteer: [['Reading buddies', 'Bedok North Community Club', '9 hours']],
    praise: { 'Well prepared': 9, Encouraging: 7, Patient: 4 },
    reviews: [[5, 'Parent, Secondary 4', 'December 2026', 'Calm and well prepared. My daughter looks forward to it.'], [4, 'Parent, Primary 4', 'October 2026', 'Clear notes after each lesson.']],
  },
};

// What a tutor wrote about themselves: { about, free, speaks, checked }. Kept in this tab.
export const mine = () => { try { return JSON.parse(sessionStorage.getItem('tutorme') || '{}'); } catch { return {}; } };

/** Everything a profile shows. `a` is an application: a sample tutor, or { me: true }. */
export function profileOf(a) {
  const base = TUTORS[a.name] && !a.me ? TUTORS[a.name] : { since: new Date().toLocaleDateString('en-SG', { month: 'long', year: 'numeric' }), taught: 0, missed: 0, stars: [], lessons: [], volunteer: [], praise: {}, reviews: [], ...(a.me ? mine() : {}) };
  const p = { ...base, name: a.name, level: a.level, minor: a.minor, stars: [...base.stars], lessons: [...base.lessons], praise: { ...base.praise }, reviews: [...base.reviews] };
  load().filter((r) => r.tutor && keyOf(r.tutor) === keyOf(a)).forEach((r) => {
    const kept = r.lessons.filter((l) => l.state === 'done' || l.state === 'paid').length;
    p.taught += kept; p.missed += r.lessons.filter((l) => l.state === 'missed' && l.by === 'tutor').length;
    if (kept) p.lessons.unshift([title(r), 'Booked in this tab', `${kept} ${kept === 1 ? 'lesson' : 'lessons'}`]);
    if (!r.review) return;
    p.stars.push(r.review.stars); r.review.picks.forEach((s) => { p.praise[s] = (p.praise[s] || 0) + 1; });
    p.reviews.unshift([r.review.stars, `Parent, ${r.level}`, 'Just now', r.review.text, r.id]);
  });
  p.average = p.stars.length >= NEED ? (p.stars.reduce((x, y) => x + y, 0) / p.stars.length).toFixed(1) : '';
  p.attendance = p.taught + p.missed ? `${Math.round((p.taught / (p.taught + p.missed)) * 100)}%` : '';
  return p;
}

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z';
export const star = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), d = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'star'); s.setAttribute('aria-hidden', 'true'); d.setAttribute('d', STAR); s.append(d); return s; };
/** Five small stars, `n` of them filled. */
export const stars = (n) => { const s = el('span', 'stars5'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${n} out of 5 stars`); s.append(...Array.from({ length: 5 }, (_, i) => { const x = star(); if (i < n) x.classList.add('is-on'); return x; })); return s; };
export const face = (name) => { const s = el('span', 'face', ([...String(name).trim()][0] || '?').toUpperCase()); s.setAttribute('aria-hidden', 'true'); return s; };

/** One line for a list: the rating and how much they've taught. */
export function rateLine(a) {
  const p = profileOf(a), line = el('p', 'rate');
  if (p.average) { const on = star(); on.classList.add('is-on'); line.append(on, el('strong', '', p.average), el('span', '', `(${p.stars.length} ratings)`), el('span', '', `${p.taught} lessons taught`)); }
  else line.append(el('strong', '', 'New tutor'), el('span', '', p.taught ? `${p.taught} ${p.taught === 1 ? 'lesson' : 'lessons'} taught` : 'No ratings yet'));
  return line;
}

const block = (name, ...kids) => { const s = el('section', 'tp__s'); s.append(el('h3', '', name), ...kids); return s; };
const rows = (list) => { const u = el('ul', 'tp__rows'); u.append(...list.map(([a, b, c]) => { const li = el('li'), t = el('div'); t.append(el('strong', '', a), el('span', '', b)); li.append(t, el('em', '', c)); return li; })); return u; };

/** The full profile, in a panel. `acts` are the buttons at the bottom; `own` is the tutor looking at their own. */
export function openProfile(a, { r, own = false, checked = true, acts = [] } = {}) {
  const p = profileOf(a), d = el('dialog', 'tp'), body = el('div', 'tp__body'), top = el('div', 'tp__top');
  const close = btn('', 'tp__x', () => d.close()); close.setAttribute('aria-label', 'Close profile');
  close.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const h = Object.assign(el('h2', '', p.name), { id: 'tp-h', tabIndex: -1 }), names = el('div');
  names.append(h, el('p', '', `${p.level}. On Rung since ${p.since}`)); top.append(face(p.name), names);
  const stat = (big, small, on) => { const x = el('div'), b = el('dd', '', big); if (on) { const s = star(); s.classList.add('is-on'); b.append(s); } x.append(el('dt', '', small), b); return x; };
  const facts = el('dl', 'tp__stats');
  facts.append(p.average ? stat(p.average, `Average rating (${p.stars.length})`, true) : stat('New', `${p.stars.length} of ${NEED} ratings so far`), stat(p.taught, 'Lessons taught'), stat(p.attendance || '–', 'Attendance rate'));
  const ok = el('ul', 'tp__ok'); ok.append(...(checked ? ['Report card checked by our team', ...(p.minor ? ['Under 18, and their parent agreed'] : [])] : []).map((t) => el('li', '', t)));
  body.append(top, facts, ok);
  if (own) body.append(el('p', 'tp__note', `${checked ? '' : 'Your report card is still being checked. '}This is what parents see. Your average shows after ${NEED} ratings. Moving a lesson never lowers your attendance rate.`));
  if (p.about) body.append(block('About', el('p', '', p.about)));
  const know = [...(a.result ? [[r?.subject || 'Subject', 'From their report card', a.result]] : []), ...(p.free ? [['Usually free', p.free, '']] : []), ...(p.speaks ? [['Speaks', p.speaks, '']] : [])];
  if (know.length) body.append(block('Good to know', rows(know)));
  if (p.lessons.length) body.append(block('Lessons on Rung', rows(p.lessons)));
  if (p.volunteer.length) body.append(block('Volunteering', rows(p.volunteer)));
  const praise = Object.entries(p.praise).sort((x, y) => y[1] - x[1]);
  if (p.reviews.length) {
    const chips = el('ul', 'tp__praise'), list = el('ul', 'tp__rev');
    chips.append(...praise.map(([s, n]) => { const li = el('li'); li.append(s, el('b', '', n)); li.setAttribute('aria-label', `${s}, ${n} ${n === 1 ? 'time' : 'times'}`); return li; }));
    list.append(...p.reviews.map(([n, who, when, text]) => {
      const li = el('li'), t = el('div', 'tp__by'); t.append(stars(n), el('span', '', `${who}, ${when}`)); li.append(t); if (text) li.append(el('p', '', text));
      if (own) li.append(btn('This is unfair', 'link-btn', (b) => b.replaceWith(el('p', 'tp__note', 'Thanks. Our team would hide it while they check. This is a demo, so nothing was sent.'))));
      return li;
    }));
    body.append(block('What parents say', ...(praise.length ? [chips] : []), list));
  } else body.append(block('What parents say', el('p', '', own ? 'No ratings yet. Parents can rate you after a lesson.' : 'No ratings yet. You could be the first.')));
  if (!a.me) body.append(el('p', 'tp__note', 'Sample tutor for this demo.'));
  d.setAttribute('aria-labelledby', 'tp-h'); d.append(close, body);
  if (acts.length) { const foot = el('div', 'tp__go'); foot.append(...acts.map(([text, cls, fn]) => btn(text, cls, () => { d.close(); fn(); }))); d.append(foot); }
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal(); h.focus({ preventScroll: true });
}

/** The tutor writes the parts of the profile that aren't worked out for them. */
export function editMe(done) {
  const d = sheet('talk', 'Edit your profile'), form = el('form'), now = mine(), err = el('p', 'q__err'), nav = el('div', 'step__nav');
  const ask = (id, text, hint, x, max) => { const q = el('div', 'q'), l = Object.assign(el('label', 'q__l', text), { htmlFor: `me-${id}` }); l.append(el('small', '', hint)); Object.assign(x, { id: `me-${id}`, name: id, value: now[id] || '', maxLength: max }); q.append(l, x); return q; };
  err.hidden = true; err.setAttribute('role', 'alert'); form.noValidate = true;
  nav.append(Object.assign(el('button', 'btn btn--primary', 'Save'), { type: 'submit' }), btn('Cancel', 'btn btn--quiet', () => d.close()));
  form.append(el('h2', '', 'Edit your profile'), ask('about', 'About you', 'How you teach, in two or three sentences', Object.assign(el('textarea'), { rows: 4 }), 300),
    ask('free', 'When are you usually free?', 'For example, weekday evenings', Object.assign(el('input'), { type: 'text', autocomplete: 'off' }), 80), ask('speaks', 'Languages you can teach in', 'For example, English and Mandarin', Object.assign(el('input'), { type: 'text', autocomplete: 'off' }), 80), err, nav);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = ['about', 'free', 'speaks'].map((n) => form.elements[n]), wrong = f.find((x) => contactProblem(x.value));
    err.textContent = wrong ? contactProblem(wrong.value).message.replace('in chat', 'here') : ''; err.hidden = !wrong;
    if (wrong) return wrong.focus();
    try { sessionStorage.setItem('tutorme', JSON.stringify(Object.fromEntries(f.map((x) => [x.name, x.value.trim()])))); } catch { /* demo only */ }
    d.close(); done();
  });
  d.append(form); d.showModal(); form.elements.about.focus();
}

/** The parent rates the tutor once per booking, and can change it. */
export function rate(r, done) {
  const d = sheet('talk rateit', `Rate ${r.tutor.name}`), form = el('form'), was = r.review || { stars: 0, picks: [], text: '' };
  const set = el('fieldset', 'q rateit__stars'), row = el('div', 'rateit__row'), word = el('p', 'rateit__word', was.stars ? WORDS[was.stars] : 'Tap a star');
  word.setAttribute('aria-live', 'polite');
  row.append(...[1, 2, 3, 4, 5].map((n) => { const l = el('label'), i = Object.assign(el('input'), { type: 'radio', name: 'stars', value: n, checked: n === was.stars }); i.setAttribute('aria-label', `${n} ${n === 1 ? 'star' : 'stars'}, ${WORDS[n].toLowerCase()}`); l.append(i, star()); return l; }));
  set.append(el('legend', '', `How was ${r.tutor.name}?`), row, word);
  const good = el('fieldset', 'q'), chips = el('div', 'chips'), err = el('p', 'q__err'), q = el('div', 'q'), nav = el('div', 'step__nav');
  chips.append(...STRENGTHS.map((s) => { const l = el('label', 'opt'), i = Object.assign(el('input'), { type: 'checkbox', name: 'good', value: s, checked: was.picks.includes(s) }); l.append(i, el('span', '', s)); return l; }));
  const lg = el('legend', '', 'What went well?'); lg.append(el('small', '', 'Pick up to 3, or skip')); good.append(lg, chips);
  const l = Object.assign(el('label', 'q__l', 'A short review (optional)'), { htmlFor: 'rate-t' }), t = Object.assign(el('textarea'), { id: 'rate-t', rows: 3, maxLength: 240, value: was.text });
  l.append(el('small', '', "Other parents see this, without your name. Leave out your child's name")); q.append(l, t);
  err.hidden = true; err.setAttribute('role', 'alert'); form.noValidate = true;
  const low = el('p', 'talk__note', 'Sorry it went badly. Our team reads low ratings before they show, and may write to you.'); low.hidden = !was.stars || was.stars > 2;
  nav.append(Object.assign(el('button', 'btn btn--primary', was.stars ? 'Save rating' : 'Send rating'), { type: 'submit' }), btn('Not now', 'btn btn--quiet', () => d.close()));
  form.append(el('p', 'apply__at', title(r)), set, low, good, q, err, nav);
  form.addEventListener('change', (e) => {
    if (e.target.name === 'stars') { word.textContent = WORDS[e.target.value]; low.hidden = +e.target.value > 2; err.hidden = true; }
    if (e.target.name === 'good') { const on = form.querySelectorAll('[name=good]:checked').length >= 3; form.querySelectorAll('[name=good]:not(:checked)').forEach((x) => { x.disabled = on; }); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = +form.querySelector('[name=stars]:checked')?.value || 0, text = t.value.trim(), bad = !n ? 'Tap a star first.' : text && (contactProblem(text)?.message || '').replace('in chat', 'here');
    err.textContent = bad; err.hidden = !bad;
    if (bad) return (n ? t : form.querySelector('[name=stars]')).focus();
    change(r.id, (x) => { x.review = { stars: n, picks: [...form.querySelectorAll('[name=good]:checked')].map((c) => c.value), text }; });
    d.close(); done(n);
  });
  d.append(form); d.showModal(); form.dispatchEvent(new Event('change')); (form.querySelector('[name=stars]:checked') || form.querySelector('[name=stars]')).focus();
}
