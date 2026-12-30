// My roles: who has applied to each role, their profile, and Approve or Decline.
// Used by org-live.js for real (Supabase) and for the demo (sample students, kept in this tab).
import { cantMake, ME } from './absence.js';
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
const says = (e) => (e?.message || 'Something went wrong').replace(/^.*exception:\s*/i, '');
const day = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' }); };
const short = (t) => t.replace(/^Primary /, 'P').replace(/^Secondary /, 'Sec ');
const LABEL = { waiting: 'New', waitlist: 'Waitlist', accepted: 'Approved', declined: 'Declined', dropped: 'Dropped out' };

async function mount(api) {
  const box = document.querySelector('[data-appl]'), wrap = box.querySelector('[data-list]'), err = box.querySelector('[role=alert]');
  const fail = (m) => { err.textContent = m; err.hidden = !m; if (m) err.scrollIntoView({ block: 'center' }); };
  async function act(li, run) {
    const btns = [...li.querySelectorAll('button')]; btns.forEach((b) => { b.disabled = true; });
    const bad = await run();
    btns.forEach((b) => { b.disabled = false; });
    fail(bad);
    if (!bad) await draw();
  }
  function card(a) {
    const li = el('li'), people = a.people || [], left = Math.max(0, a.places - a.taken);
    const state = a.status === 'waiting' && people.length > left ? 'waitlist' : a.status;
    li.append(el('h3', '', a.kind === 'group' ? `${a.group} (${people.length})` : people[0]?.name || 'Volunteer'),
      el('p', `myrole__next appl__is--${state}`, LABEL[state]));
    people.forEach((p) => {
      if (a.kind === 'group') li.append(el('p', 'appl__name', p.name));
      if (a.status === 'dropped') return;
      li.append(el('p', '', `${p.level}${p.minor ? ', under 18' : ''}. ${Number(p.hours) || 0} VIA hours approved.`));
      const tags = el('div', 'appl__tags');
      const teach = (p.teaches || []).map(short).join(', '), subj = (p.subjects || []).join(', ');
      if (teach) tags.append(el('span', '', `Teaches ${teach}`));
      if (subj) tags.append(el('span', '', subj));
      li.append(tags);
      (p.away || []).forEach((x) => li.append(el('p', 'appl__note', `Can't make ${day(x.date)}${x.reason ? `: "${x.reason}"` : '.'}`)));
    });
    if (a.status === 'dropped') li.append(el('p', 'appl__note', `${a.late ? 'Less than 24 hours before a session, so no replacement for it.' : 'Their place is open again.'}${a.note ? ` Reason: "${a.note}"` : ''}`));
    else if (a.note) li.append(el('p', '', `Their note: ${a.note}`));
    const nav = el('div', 'step__nav'), btn = (t, cls, fn) => { const b = Object.assign(el('button', cls, t), { type: 'button' }); b.addEventListener('click', fn); nav.append(b); };
    if (a.status === 'waiting') {
      const minors = people.filter((p) => p.minor).map((p) => p.name).join(', ');
      let tick = null;
      if (state === 'waitlist') li.append(el('p', '', left ? `Only ${left} place${left === 1 ? '' : 's'} left. They stay on the waitlist.` : 'The role is full. They stay on the waitlist.'));
      else {
        if (minors) {
          const l = el('label', 'opt appl__ok'); tick = Object.assign(el('input'), { type: 'checkbox' });
          l.append(tick, el('span', '', `I have a consent form signed by a parent or guardian for ${minors}`)); li.append(l);
        }
        btn('Approve', 'btn btn--primary btn--small', () => {
          if (tick && !tick.checked) return fail(`Tick the consent box for ${minors} first. Collect the signed form yourself; don't upload it here.`);
          act(li, () => api.decide(a, true, !!tick));
        });
      }
      btn('Decline', 'btn btn--quiet btn--small', () => act(li, () => api.decide(a, false, false)));
    } else if (a.status !== 'dropped') btn('Undo', 'link-btn', () => { if (confirm('Move this back to New?')) act(li, () => api.reopen(a)); });
    if (nav.children.length) li.append(nav);
    return li;
  }
  async function draw() {
    const data = await api.list();
    box.hidden = false;
    if (!data) return fail("We couldn't load your applicants. Refresh the page to try again.");
    box.querySelector('[data-none]').hidden = !!data.length;
    const roles = new Map(), order = { waiting: 0, accepted: 1, declined: 2, dropped: 3 };
    data.forEach((a) => { if (!roles.has(a.role_id)) roles.set(a.role_id, []); roles.get(a.role_id).push(a); });
    wrap.replaceChildren(...[...roles.values()].flatMap((rows) => {
      const { role, taken, places } = rows[0], h = el('h4', 'appl__role', role), ul = el('ul', 'myrole-list');
      h.append(el('span', '', `  ${taken} of ${places} place${places === 1 ? '' : 's'} filled`));
      ul.append(...rows.sort((a, b) => order[a.status] - order[b.status]).map(card));
      return [h, ul];
    }));
  }
  await draw();
  return draw;
}

export async function applicants(sb) {
  const { data: org } = await sb.rpc('my_org');
  const call = async (fn, args) => { const { error } = await sb.rpc(fn, args); return error ? says(error) : ''; };
  return mount({
    list: async () => (await sb.rpc('centre_applications', { p_org: org })).data,
    decide: (a, yes, held) => call('decide_via_application', { p_app: a.id, p_accept: yes, p_consent_held: held }),
    reopen: (a) => call('centre_reopen_via_application', { p_app: a.id }),
  });
}

/* Demo: four sample students apply to every role posted in this tab */
const SAMPLE = [
  { name: 'Aisha T.', level: 'Secondary 3', minor: true, hours: 12, teaches: ['Primary 3', 'Primary 4', 'Primary 5'], subjects: ['English', 'Maths'] },
  { name: 'Daniel L.', level: 'Secondary 3', minor: true, hours: 8, teaches: ['Primary 5', 'Primary 6'], subjects: ['Maths', 'Science'] },
  { name: 'Mei Ling C.', level: 'JC 1', minor: true, hours: 0, teaches: ['Primary 1', 'Primary 2'], subjects: ['English', 'Chinese'] },
  { name: 'Ryan P.', level: 'University', minor: false, hours: 30, teaches: ['Primary 6', 'Secondary 1', 'Secondary 2'], subjects: ['Maths'] },
];
const read = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k) || d); } catch { return JSON.parse(d); } };
export async function demo() {
  const choose = (a, to) => { const all = read('decisions', '{}'); all[a.id] = to; try { sessionStorage.setItem('decisions', JSON.stringify(all)); } catch { /* demo only */ } return ''; };
  const draw = await mount({
    list: async () => {
      const said = read('decisions', '{}'), gone = read('dropped', '{}');
      return read('posted', '[]').flatMap((r) => {
        const rows = SAMPLE.map((p) => {
          const id = `${r.title}|${p.name}`, out = p.name === ME && gone[`${r.at}|${r.title}`];
          const status = out ? 'dropped' : said[id] === 'approved' ? 'accepted' : said[id] || (p.name === ME ? 'accepted' : 'waiting');
          const away = (r.dates || []).map((date) => ({ date, v: cantMake(r.title, date)[p.name] })).filter((x) => x.v).map((x) => ({ date: x.date, reason: x.v.why }));
          return { id, role_id: r.title, role: r.title, places: Number(r.need), status, late: !!out?.late, kind: 'one', people: [{ ...p, away }] };
        });
        const taken = rows.filter((a) => a.status === 'accepted').length;
        return rows.map((a) => ({ ...a, taken }));
      });
    },
    decide: async (a, yes) => choose(a, yes ? 'approved' : 'declined'),
    reopen: async (a) => choose(a, 'waiting'),
  });
  document.addEventListener('role-posted', draw);
}
