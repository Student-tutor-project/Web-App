// Landing page behaviour for the demo.
import { hrs, myHours } from './via.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const body = document.body;

/* ---------- Save a seat: the sentence on the right drives the room on the left ---------- */
const seat = document.querySelector('.seat');
const modes = [...seat.querySelectorAll('[name=mode]')];
const note = seat.querySelector('.seat__note');
const signs = { tutor: document.querySelector('[data-choice=tutor]'), student: document.querySelector('[data-choice=student]') };
const plain = Object.fromEntries(Object.entries(signs).map(([k, s]) => [k, [s.querySelector('.sign__title').textContent, s.querySelector('.sign__sub').textContent]]));
const mode = () => modes.find((m) => m.checked).value;
const line = () => seat.querySelector(`.say[data-mode=${mode()}]`);
const blanks = () => [...(line()?.querySelectorAll('select') || [])];
const picked = (name) => name && line()?.querySelector(`[name=${name}]`)?.value || '';
const full = () => blanks().length > 0 && blanks().every((s) => s.value);

/* Chairs swivel on soft springs, each a touch later than the last, so a change of mind never snaps */
const poses = {
  rest: [0, 0, 0, 0, 0, 0, 0, 0],
  pair: [-0.62, 0.62, -0.16, 0.16, 0, 0, 0, 0],
  share: [-0.26, 0.26, 0, 0, 0, 0, 0, 0],
  open: [0.5, 0.34, -0.3, -0.46, -0.26, -0.14, 0.18, 0.3],
};
let chairs = null, poseFrame = 0, poseNow = 'rest';
const pose = (name) => {
  const r = window.room;
  if (!r || (name === poseNow && chairs)) return;
  if (!chairs) {
    const one = r.choices.tutor.obj;
    chairs = one.parent.children.filter((c) => c.children.length === one.children.length && Math.abs(c.position.y - one.position.y) < 1e-4 && Math.abs(c.position.z) > 0.9)
      .map((obj) => ({ obj, turn: obj.rotation.y, at: 0, v: 0 }));
  }
  poseNow = name;
  if (calm) return chairs.forEach((c, i) => { c.at = poses[name][i]; c.obj.rotation.y = c.turn + c.at; });
  cancelAnimationFrame(poseFrame);
  let last = performance.now();
  const step = (time) => {
    const all = Math.min(0.1, Math.max(0, (time - last) / 1000)), n = Math.ceil(all / 0.016) || 1, dt = all / n;
    last = time;
    let busy = false;
    chairs.forEach((c, i) => {
      const to = poses[poseNow][i], k = 13 - i * 0.9;
      for (let s = 0; s < n; s++) { c.v += (k * (to - c.at) - 1.85 * Math.sqrt(k) * c.v) * dt; c.at += c.v * dt; }
      if (Math.abs(to - c.at) + Math.abs(c.v) > 0.0008) busy = true; else { c.at = to; c.v = 0; }
      c.obj.rotation.y = c.turn + c.at;
    });
    r.renderer.shadowMap.needsUpdate = true;
    if (busy) poseFrame = requestAnimationFrame(step);
  };
  poseFrame = requestAnimationFrame(step);
};

let scene = 0;

/* The student's VIA hours, under the sign-up button */
const via = document.querySelector('[data-via]');
const deleted = sessionStorage.getItem('pfdeleted') === '1';
const showHours = () => {
  const me = myHours(), top = Math.max(...me.weeks.map((w) => w.h), 1);
  via.querySelector('[data-vtotal]').textContent = hrs(me.total);
  via.querySelector('[data-vmore]').textContent = `${me.sessions} ${me.sessions === 1 ? 'session' : 'sessions'}${me.run > 1 ? `, ${me.run} weeks in a row` : ''}`;
  via.querySelector('[data-vnote]').hidden = !me.sample;
  via.querySelector('[data-vbars]').replaceChildren(...me.weeks.map((w) => {
    const li = document.createElement('li'), bar = document.createElement('i');
    li.setAttribute('aria-label', `Week of ${w.d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })}: ${hrs(w.h)}`);
    bar.style.height = `${w.h / top * 100}%`; li.append(bar); return li;
  }));
};
showHours();
addEventListener('pageshow', (e) => { if (e.persisted) showHours(); });

const copy = {
  centre: { who: 'student', name: 'subject', what: 'day', go: 'Post a role', note: 'We check every organisation first.', done: 'Next, finish your role and tell us about your centre.' },
  teach: { who: 'tutor', name: 'age', what: '', go: 'Sign up to volunteer', note: 'Open to students aged 13 and up.', done: 'Next, create your account.' },
};
const card = (who, title, sub) => {
  signs[who].querySelector('.sign__title').textContent = title;
  signs[who].querySelector('.sign__sub').textContent = sub;
};
const update = () => {
  const c = copy[mode()], other = c.who === 'tutor' ? 'student' : 'tutor';
  seat.querySelectorAll('.say').forEach((s) => { s.hidden = s !== line(); });
  blanks().forEach((s) => s.classList.toggle('is-set', !!s.value));
  const sub = picked(c.what);
  const any = !!(picked(c.name) || sub);
  body.classList.toggle('has-seat', any);
  signs[c.who].classList.toggle('is-mine', any); signs[other].classList.remove('is-mine');
  card(c.who, picked(c.name) || plain[c.who][0], sub || plain[c.who][1]);
  card(other, ...plain[other]);
  seat.querySelector('[type=submit]').textContent = c.go;
  note.textContent = full() ? c.done : c.note;
  note.classList.remove('is-bad');
  via.hidden = deleted || mode() !== 'teach';
  if (scene === 0) pose(full() ? 'pair' : blanks().some((s) => s.value) ? 'share' : 'rest');
};
seat.addEventListener('change', () => update());
seat.addEventListener('submit', (e) => {
  e.preventDefault();
  const empty = blanks().find((s) => !s.value);
  if (empty) {
    note.textContent = empty.dataset.need; note.classList.add('is-bad');
    return empty.focus();
  }
  const page = mode() === 'teach' ? 'volunteer' : 'centre';
  try { sessionStorage.setItem('seat', JSON.stringify({ page, answers: Object.fromEntries(blanks().map((s) => [s.name, s.value])) })); } catch { /* private mode: the form simply starts empty */ }
  body.classList.add('leaving');
  setTimeout(() => { location.href = `./${page}.html`; }, calm ? 0 : 450);
});
/* Tapping a chair, or a "save a seat" link further down, starts the sentence */
const start = (m, offer) => {
  modes.forEach((x) => { x.checked = x.value === m; });
  
  update();
  (blanks().find((s) => !s.value) || seat.querySelector('[type=submit]')).focus({ preventScroll: true });
};
signs.student.addEventListener('click', () => start('centre'));
signs.tutor.addEventListener('click', () => start('teach'));
document.querySelectorAll('[data-seat]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  window.lenis?.scrollTo ? window.lenis.scrollTo(0, { duration: calm ? 0 : 1.2, onComplete: () => start(a.dataset.seat, a.dataset.offer) }) : (scrollTo({ top: 0, behavior: 'instant' }), start(a.dataset.seat, a.dataset.offer));
}));
/* Answers given while the room was still loading show up as soon as it's ready */
addEventListener('room-ready', () => { update(); place(); });
addEventListener('pageshow', (e) => { if (e.persisted) body.classList.remove('leaving'); });
update();

/* Where we are in the story: each promise has its own chairs */
const beats = [...document.querySelectorAll('.beat')], rail = [...document.querySelectorAll('.rail a')];
const story = document.getElementById('story');
const phone = matchMedia('(max-width:759px)');
const words = beats.flatMap((b) => [...b.children].flatMap((c) => (c.classList.contains('seat') ? [...c.children] : c.classList.contains('seats') ? [] : c)));
/* Phones: the room sits above the words, so each line fades out before it reaches the picture */
const fade = (h) => {
  const edge = phone.matches ? document.getElementById('stage').offsetHeight - h * 0.08 + 14 : 0;
  const at = words.map((w) => (phone.matches ? Math.min(1, Math.max(0, (w.getBoundingClientRect().top - edge) / 34)) : 1));
  words.forEach((w, n) => {
    w.style.opacity = at[n] < 1 ? at[n] : '';
    w.style.visibility = at[n] ? '' : 'hidden';
  });
};
const place = () => {
  const y = scrollY, h = innerHeight;
  body.classList.toggle('is-past-hero', y > h * 0.3);
  body.classList.toggle('is-past-story', y > story.offsetHeight - h * 0.6);
  let i = 0;
  while (i < beats.length - 1 && y >= (beats[i].offsetTop + beats[i + 1].offsetTop) / 2) i++;
  fade(h);
  body.dataset.scene = i;
  if (i !== scene && window.room) {
    scene = i;
    if (i) pose(['', 'rest', 'pair', 'share', 'open'][i]); else { poseNow = ''; update(); }
  }
  rail.forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
};
addEventListener('scroll', place, { passive: true });
addEventListener('resize', place);
place();

/* The lesson hour: pick a part by click or arrow keys */
const tabs = [...document.querySelectorAll('.track [role=tab]')];
const pickPart = (n, focus) => {
  tabs.forEach((t, i) => {
    t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1;
    document.getElementById(`p${i}`).classList.toggle('is-on', i === n);
  });
  if (focus) tabs[n].focus();
};
tabs.forEach((t, i) => {
  t.addEventListener('click', () => pickPart(i));
  t.addEventListener('keydown', (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); pickPart((to + tabs.length) % tabs.length, true);
  });
});

/* The calendar marks today's stage, in Singapore time */
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date());
const stages = [...document.querySelectorAll('.cal li')];
const now = today < '2027-06-01' ? stages.findLastIndex((s) => s.dataset.from <= today) : -1;
stages.forEach((s, i) => s.classList.toggle('is-done', i < now));
if (now >= 0) {
  stages[now].classList.add('is-now');
  stages[now].setAttribute('aria-current', 'step');
  stages[now].prepend(Object.assign(document.createElement('span'), { className: 'here', textContent: 'We’re here' }));
}
