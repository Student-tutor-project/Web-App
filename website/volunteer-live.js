// Real student sign-up. Runs beside join.js, which draws the steps and checks the answers.
import { OPEN, mayBeSignedIn, client, student, saveProfile, live, says, el } from './live.js';
const form = document.querySelector('form.join__form'), done = document.querySelector('.join__done');
const review = [...form.querySelectorAll('.step')].at(-1), f = form.elements;

function finish(title, text, link) {
  done.querySelector('h2').textContent = title;
  done.querySelector('p').textContent = text;
  done.querySelector('[data-profile]').hidden = true;
  done.querySelector('[data-work]').hidden = !link; done.querySelector('.prof__h').hidden = true;
  form.hidden = true; done.hidden = false; scrollTo({ top: 0 }); done.querySelector('h2').focus();
}

function real(me) {
  live();
  const hide = (n) => { const q = f[n].closest?.('.q') || f[n][0].closest('.q'); q.hidden = true; };
  hide('age'); // the birth year answers it
  form.querySelector('[data-docs]').dataset.skip = ''; // photos and report cards are only in the demo until there is private storage for them
  form.dispatchEvent(new Event('stepschange'));
  f.password.minLength = 12;
  f.password.closest('.q').dataset.need = 'Enter a password of at least 12 characters.';
  f.password.closest('.q').querySelector('small').textContent = "At least 12 characters. You'll use it to log in.";
  if (me) { hide('email'); hide('password'); }
  form.addEventListener('submit', async (e) => {
    if (review.hidden) return; // earlier steps belong to join.js
    e.preventDefault(); e.stopImmediatePropagation();
    const btn = review.querySelector('[type=submit]');
    let err = review.querySelector('.q__err');
    if (!err) { err = el('p', 'q__err'); err.setAttribute('role', 'alert'); review.querySelector('.step__nav').before(err); }
    err.textContent = '';
    const picked = (n) => [...form.querySelectorAll(`[name=${n}]:checked`)].map((x) => x.value);
    const v = { first_name: f.name.value.trim().split(/\s+/)[0].slice(0, 40), level: picked('mylevel')[0], birth_year: Number(f.birthyear.value), subjects: picked('subjects'), teaches: picked('level') };
    btn.disabled = true;
    try {
      const db = await client();
      if (me) {
        const { error } = await saveProfile(db, v);
        if (error) { err.textContent = `That didn't save: ${says(error)}`; return; }
        return finish('Your profile is ready', 'Next, choose some volunteering work.', true);
      }
      const email = f.email.value.trim();
      const { data, error } = await db.auth.signUp({ email, password: f.password.value, options: { emailRedirectTo: `${location.origin}/roles.html`, data: { volunteer: v } } });
      if (error) { err.textContent = /registered|exists/i.test(error.message) ? 'That email already has an account. Log in instead.' : `That didn't work: ${says(error)}`; return; }
      f.password.value = '';
      if (!data.session) return finish('Check your inbox', `We sent a link to ${email}. Click it to confirm your email, then you can apply for roles. Nothing there? Check your spam folder.`, false);
      const { error: e2 } = await saveProfile(db, v);
      if (e2) { err.textContent = `Your account is made, but your profile didn't save: ${says(e2)}. Try again.`; me = true; return; }
      finish('Your profile is ready', 'Next, choose some volunteering work.', true);
    } catch { err.textContent = "We couldn't reach the server. Check your connection and try again."; } finally { btn.disabled = false; }
  }, true);
}

if (mayBeSignedIn()) {
  try {
    const me = await student();
    if (me?.via.profile) location.replace('./roles.html');
    else if (me) real(me);
    else if (OPEN) real(null);
  } catch { if (OPEN) real(null); }
} else if (OPEN) real(null);
