// Organisations for real (Supabase). Runs before join.js and post.js.
// - Signed in with an organisation: My roles loads and saves roles in the database (window.orgLive, window.orgRoles).
// - Signed out: the page stays the demo, unless the address has ?test, which turns on real sign-up.
//   To open real sign-up to everyone later, set OPEN to true.
// The database decides what anyone may do: only approved organisations can post (post_via_role).
const SUPABASE_URL = 'https://jyznsezzathcxoutpglt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_UO-oEjStXmfdChhePoDyiQ_de7VTTZM'; // publishable: safe in the page
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const OPEN = new URLSearchParams(location.search).has('test');

const apply = document.querySelector('form.join__form'), done = document.querySelector('.join__done');
const post = document.querySelector('.post');
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const liveOn = () => { $$('[data-demo]').forEach((x) => { x.hidden = true; }); $$('[data-live]').forEach((x) => { x.hidden = false; }); };

const clock = (hm) => { const [h, m] = hm.split(':').map(Number), H = h % 24, h12 = H % 12 || 12; return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${H < 12 ? 'am' : 'pm'}`; };
const card = (r) => ({ title: r.title, subject: r.subject, kids: r.kids, need: String(r.need), where: r.where, dates: r.dates, weeks: r.weeks,
  time: `${clock(r.start)} to ${r.end === '24:00' ? '12 am' : clock(r.end)}` });
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const says = (e) => (e?.message || 'Something went wrong').replace(/^.*exception:\s*/i, '');

async function home() {
  const { data, error } = await sb.rpc('my_org_home');
  return error ? null : data;
}

// Waiting, declined or paused: one clear panel, no demo buttons.
function waiting(h, email) {
  const copy = {
    pending: [`Thanks. We're checking ${h.name}`, `We'll email ${email} once you're approved, usually within 3 working days. Then log in to post roles.`],
    declined: [`We couldn't approve ${h.name}`, h.note || 'Reply to our email if you think this is a mistake.'],
    suspended: [`${h.name} is paused`, 'Your roles are hidden for now. Reply to our email to talk to us.'],
  }[h.status] || [h.name, ''];
  done.querySelector('h2').textContent = copy[0];
  done.querySelector('p').textContent = copy[1];
  liveOn();
  addSignout(done);
  window.orgOnly(done);
}

function addSignout(panel) {
  let b = panel.querySelector('[data-signout]');
  if (!b) { b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn--quiet', textContent: 'Log out' }); b.dataset.signout = ''; panel.append(b); }
  b.hidden = false;
}
document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-signout]')) return;
  await sb.auth.signOut();
  try { sessionStorage.removeItem('org'); } catch { /* private mode */ }
  location.href = './account.html';
});

async function myRoles(h, email) {
  try { sessionStorage.setItem('org', h.name); } catch { /* private mode */ } // names the attendance records and downloads
  window.orgRoles = h.roles.map(card);
  window.orgLive = {
    async post(role) {
      const { error } = await sb.rpc('post_via_role', {
        p_title: role.title, p_subject: role.subject, p_level: role.kids, p_dates: role.dates,
        p_start: hhmm(role.start), p_end: hhmm(role.end), p_places: Number(role.need), p_location: role.where, p_weeks: role.weeks,
      });
      if (error) return `That didn't save: ${says(error)}`;
      const fresh = await home();
      if (fresh) window.orgRoles = fresh.roles.map(card);
      return '';
    },
  };
  liveOn();
  window.orgEnter(email);
  post.querySelector('[data-org]').textContent = h.name;
  post.querySelector('[data-signout]').hidden = false;
  document.dispatchEvent(new Event('role-posted')); // draw the saved roles
  (await import('./applicants.js?v=2')).applicants(sb);
}

// Real sign-up (only with ?test): make the account, then the application. It waits for an admin's yes.
function signUp() {
  liveOn();
  const review = $$('.step', apply).at(-1), bad = done.querySelector('[data-liveerr]');
  apply.addEventListener('submit', async (e) => {
    if (review.hidden) return; // earlier steps: join.js checks the answers
    e.preventDefault(); e.stopImmediatePropagation();
    const f = apply.elements, btn = review.querySelector('[type=submit]');
    const name = f.centre.value.trim(), contact = f.name.value.trim(), phone = f.phone.value.trim(), email = f.email.value.trim();
    let err = review.querySelector('.q__err');
    if (!err) { err = Object.assign(document.createElement('p'), { className: 'q__err' }); err.setAttribute('role', 'alert'); review.querySelector('.step__nav').before(err); }
    err.textContent = '';
    if (f.password.value.length < 12) { err.textContent = 'Your password needs at least 12 characters. Go back to change it.'; return; }
    btn.disabled = true;
    const { data, error } = await sb.auth.signUp({ email, password: f.password.value, options: {
      emailRedirectTo: `${location.origin}/centre.html`, data: { org_apply: { name, contact, phone } } } });
    btn.disabled = false;
    if (error) { err.textContent = /registered|exists/i.test(error.message) ? 'That email already has an account. Log in instead.' : `That didn't work: ${says(error)}`; return; }
    if (!data.session) {
      // Email confirmation is on: the application is made when they first log in (see start()).
      done.querySelector('h2').textContent = 'Check your inbox';
      done.querySelector('p').textContent = `We sent a link to ${email}. Click it to confirm your email, then we'll check your organisation.`;
      bad.hidden = true; window.orgOnly(done); return;
    }
    const { error: e2 } = await sb.rpc('apply_organisation', { p_name: name, p_contact: contact, p_phone: phone });
    if (e2) { err.textContent = `Your account is made, but the application didn't save: ${says(e2)}. Log in to try again.`; return; }
    waiting((await home()) || { name, status: 'pending' }, email);
  }, true);
}

const demo = async () => (await import('./applicants.js?v=2')).demo();

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { if (OPEN) signUp(); else demo(); return; }
  // 2FA turned on but no code typed yet this session: the account page asks for it, then links back here.
  const { data: lvl } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (lvl?.nextLevel === 'aal2' && lvl.currentLevel !== 'aal2') { location.href = './account.html'; return; }
  let h = await home();
  const ask = session.user.user_metadata?.org_apply;
  if (!h && ask?.name) { await sb.rpc('apply_organisation', { p_name: ask.name, p_contact: ask.contact || '', p_phone: ask.phone || '' }); h = await home(); }
  if (!h) { if (OPEN) signUp(); else demo(); return; }
  if (h.status === 'verified') myRoles(h, session.user.email);
  else waiting(h, session.user.email);
}
// Wait for join.js and post.js (they run first and set window.orgEnter / orgOnly).
document.addEventListener('DOMContentLoaded', start);
