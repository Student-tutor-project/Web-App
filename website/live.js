// Real student accounts (Supabase), shared by volunteer.html and roles.html.
// Signed out: the pages stay the demo, unless the address has ?test, which turns on real sign-up.
// To open student sign-up to everyone later, set OPEN to true.
const URL_ = 'https://jyznsezzathcxoutpglt.supabase.co';
const KEY = 'sb_publishable_UO-oEjStXmfdChhePoDyiQ_de7VTTZM'; // publishable: safe in the page
export const OPEN = new URLSearchParams(location.search).has('test');

// Is someone signed in here, or arriving from an email link? Demo visitors never load the database code.
export const mayBeSignedIn = () => {
  if (/access_token=|error_code=/.test(location.hash)) return true;
  try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; }
};
let sb;
export async function client() {
  if (sb) return sb;
  if (!window.supabase) await new Promise((ok, no) => {
    document.head.append(Object.assign(document.createElement('script'), { src: './vendor/supabase-2.120.1.js', onload: ok, onerror: () => no(new Error('Could not load')) }));
  });
  sb = window.supabase.createClient(URL_, KEY);
  return sb;
}
export const says = (e) => (e?.message || 'Something went wrong').replace(/^.*exception:\s*/i, '');
export const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
export const live = () => {
  document.querySelectorAll('[data-demo]').forEach((x) => { x.hidden = true; });
  document.querySelectorAll('[data-live]').forEach((x) => { x.hidden = false; });
};

// The signed-in student, or null. Finishes a profile that was waiting for the email to be confirmed.
export async function student() {
  const db = await client();
  const { data: { session } } = await db.auth.getSession();
  if (!session) return null;
  const { data: lvl } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (lvl?.nextLevel === 'aal2' && lvl.currentLevel !== 'aal2') { location.href = './account.html'; return new Promise(() => {}); }
  let { data: via, error } = await db.rpc('my_via');
  if (error) throw error;
  const v = session.user.user_metadata?.volunteer;
  if (!via.profile && v?.first_name) {
    const { error: bad } = await saveProfile(db, v);
    if (!bad) ({ data: via } = await db.rpc('my_via'));
  }
  // The sign-up copy (it holds the birth year) isn't needed once the profile is saved, so remove it.
  if (via.profile && v) await db.auth.updateUser({ data: { volunteer: null } }).catch(() => {});
  return { db, session, via };
}
export const saveProfile = (db, v) => db.rpc('save_volunteer_profile', { p_first_name: v.first_name, p_level: v.level, p_birth_year: Number(v.birth_year), p_subjects: v.subjects, p_teaches: v.teaches || [] });
