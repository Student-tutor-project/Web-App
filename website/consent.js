// Consent forms for volunteers under 18. The organisation sends its own form in the chat, a parent or guardian signs it,
// the student uploads it, and staff approve each student. Parents need no account.
// Demo: this lives in the browser tab. Real version: private file storage that only the student and that organisation's staff can open.
const KEY = 'forms';
// person -> none | signed (waiting for staff) | approved | returned (staff asked for it again)
const START = { form: { name: 'Consent form.pdf' }, people: { Aisha: { state: 'approved', file: 'aisha-signed.pdf' }, Ben: { state: 'signed', file: 'ben-signed.pdf' } } };
export const forms = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || structuredClone(START); } catch { return structuredClone(START); } };
const save = (s) => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* demo only */ } };
export const formOf = (person) => forms().people[person] || { state: 'none' };
export const setPerson = (person, change) => { const s = forms(); s.people[person] = { ...(s.people[person] || { state: 'none' }), ...change }; save(s); };
export const sendForm = (name) => save({ ...forms(), form: { name } });
export const startOver = () => save({ form: null, people: {} });
// Adults need no form. Each under-18 waits only for their own.
export const mayStart = (me) => me?.age !== 'Under 18' || formOf('me').state === 'approved';

const TYPES = ['application/pdf', 'image/jpeg', 'image/png'], MB = 1024 * 1024;
export const fileProblem = (f) => (!TYPES.includes(f.type) ? 'Choose a PDF, JPG or PNG.' : f.size > 10 * MB ? 'That file is over 10 MB. Choose a smaller one.' : '');
