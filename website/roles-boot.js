// Volunteer page: real roles for signed-in students, the demo for everyone else.
import { mayBeSignedIn, student } from './live.js';
const demo = () => import('./roles.js?v=39');
if (!mayBeSignedIn()) await demo();
else {
  const cols = document.querySelector('.vcols');
  cols.hidden = true; // never show sample roles to someone with a real account
  let me = null, down = false;
  try { me = await student(); } catch { down = true; }
  if (me) (await import('./roles-live.js?v=2')).start(me);
  else if (down) document.querySelector('.vol__head').append(Object.assign(document.createElement('p'), { className: 'q__err', textContent: "We couldn't load the roles. Refresh the page to try again." }));
  else { cols.hidden = false; await demo(); }
}
