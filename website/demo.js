// Landing page behaviour for the demo.
import { books, hrs, look, myHours } from './via.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const body = document.body;

/* ---------- Student or organisation: the choice on the right drives the button and the hours card ---------- */
const seat = document.querySelector('.seat');
const modes = [...seat.querySelectorAll('[name=mode]')];
const note = seat.querySelector('.seat__note'), go = seat.querySelector('[type=submit]');
const mode = () => modes.find((m) => m.checked).value;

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
  const me = myHours();
  via.querySelector('[data-vtotal]').textContent = hrs(me.total);
  via.querySelector('[data-vmore]').textContent = `${me.sessions} ${me.sessions === 1 ? 'session' : 'sessions'}`;
  via.querySelector('[data-vnote]').hidden = !me.sample;
  via.querySelector('[data-vstack]').replaceChildren(...books(me).slice(0, 6).map((b) => { const i = document.createElement('i'); i.style.cssText = look(b); return i; }));
};
showHours();
addEventListener('pageshow', (e) => { if (e.persisted) showHours(); });

const copy = {
  centre: { go: 'Post a role', note: 'We check every organisation first.', page: 'centre' },
  teach: { go: 'Sign up to volunteer', note: 'Open to students aged 13 and up.', page: 'volunteer' },
};
const update = () => {
  const c = copy[mode()];
  go.textContent = c.go;
  note.textContent = c.note;
  via.hidden = deleted || mode() !== 'teach';
  if (scene === 0) pose('rest');
};
/* Leave with the wipe, then open the page */
const leave = (page, wait = 0) => setTimeout(() => {
  body.classList.add('leaving');
  setTimeout(() => { location.href = `./${page}.html`; }, calm ? 0 : 450);
}, wait);
seat.addEventListener('change', update);
seat.addEventListener('submit', (e) => { e.preventDefault(); leave(copy[mode()].page); });
/* Tapping a chair picks that side; tapping the laptop glides to it (the room does that), then opens Log in */
const start = (m) => { modes.forEach((x) => { x.checked = x.value === m; }); update(); go.focus({ preventScroll: true }); };
document.querySelector('[data-choice=student]').addEventListener('click', () => start('centre'));
document.querySelector('[data-choice=tutor]').addEventListener('click', () => start('teach'));
document.querySelector('[data-choice=laptop]').addEventListener('click', () => leave('account', calm ? 0 : 800));
/* The room may finish loading after someone has already scrolled */
addEventListener('room-ready', () => { update(); place(); });
addEventListener('pageshow', (e) => { if (e.persisted) { body.classList.remove('leaving'); window.room?.release(); } });
update();

/* Where we are in the story: each promise has its own chairs */
const beats = [...document.querySelectorAll('.beat')], rail = [...document.querySelectorAll('.rail a')];
const story = document.getElementById('story');
const phone = matchMedia('(max-width:759px)');
const words = beats.flatMap((b) => [...b.children].flatMap((c) => (c.classList.contains('seat') ? [...c.children] : c.classList.contains('seats') ? [] : c)));
const stage = document.getElementById('stage'), shown = words.map(() => 1);
let current = -1;
/* Runs on every scroll: measure everything first, then write only what changed, so scrolling never waits on layout */
const place = () => {
  const y = scrollY, h = innerHeight, end = story.offsetHeight;
  /* Phones: the room sits above the words, so each line fades out before it reaches the picture */
  const edge = phone.matches ? stage.offsetHeight - h * 0.08 + 14 : 0;
  const at = words.map((w) => (phone.matches ? Math.min(1, Math.max(0, (w.getBoundingClientRect().top - edge) / 34)) : 1));
  let i = 0;
  while (i < beats.length - 1 && y >= (beats[i].offsetTop + beats[i + 1].offsetTop) / 2) i++;

  at.forEach((o, n) => {
    if (o === shown[n]) return;
    shown[n] = o;
    words[n].style.opacity = o < 1 ? o : '';
    words[n].style.visibility = o ? '' : 'hidden';
  });
  body.classList.toggle('is-past-hero', y > h * 0.3);
  body.classList.toggle('is-past-story', y > end - h * 0.6);
  if (i !== current) {
    current = i;
    body.dataset.scene = i;
    rail.forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  }
  if (i !== scene && window.room) {
    scene = i;
    if (i) pose(['', 'rest', 'pair', 'share', 'open'][i]); else update();
  }
};
addEventListener('scroll', place, { passive: true });
addEventListener('resize', place);
place();
