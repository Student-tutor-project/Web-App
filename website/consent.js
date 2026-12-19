// Parent consent for volunteers under 18. Demo: the request lives in this browser tab and no email is sent.
// Real version: the request is a database row and the link goes straight to the parent, never through the student.
const KEY = 'consent';
export const consent = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
const save = (c) => { try { sessionStorage.setItem(KEY, JSON.stringify(c)); } catch { /* demo only */ } return c; };
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
// A new request gets a new link, so an old one stops working.
export const askParent = (student, parent, email) => save({ student, parent, email, token: token(), state: 'sent' });
export const askAgain = () => { const c = consent(); return c && askParent(c.student, c.parent, c.email); };
export const answer = (state, extra = {}) => save({ ...consent(), ...extra, state, at: new Date().toISOString() });
export const clearConsent = () => sessionStorage.removeItem(KEY);
export const parentLink = (c) => `./parent.html?t=${c.token}`;
export const onDay = (c) => new Date(c.at).toLocaleDateString('en-SG', { day: 'numeric', month: 'long', year: 'numeric' });
// Adults need nobody's OK. Under 18 needs an agreed request.
export const mayApply = (me) => !me || me.age !== 'Under 18' || consent()?.state === 'agreed';
