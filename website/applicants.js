// My roles, signed in for real: who has applied, with Accept and Decline. Used by org-live.js.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
const says = (e) => (e?.message || 'Something went wrong').replace(/^.*exception:\s*/i, '');

export async function applicants(sb) {
  const box = document.querySelector('[data-appl]'), list = box.querySelector('ul'), err = box.querySelector('.q__err');
  const { data: org } = await sb.rpc('my_org');
  async function act(li, fn, args) {
    const btns = [...li.querySelectorAll('button')]; btns.forEach((b) => { b.disabled = true; });
    const { error } = await sb.rpc(fn, args);
    btns.forEach((b) => { b.disabled = false; });
    err.textContent = error ? says(error) : ''; err.hidden = !error;
    if (!error) await draw();
  }
  async function draw() {
    const { data, error } = await sb.rpc('centre_applications', { p_org: org });
    box.hidden = false;
    if (error) { err.textContent = "We couldn't load your applicants. Refresh the page to try again."; err.hidden = false; return; }
    const taken = {};
    data.filter((a) => a.status === 'accepted').forEach((a) => { taken[a.role_id] = (taken[a.role_id] || 0) + a.people.length; });
    const order = { waiting: 0, accepted: 1, declined: 2 };
    box.querySelector('[data-none]').hidden = !!data.length;
    list.replaceChildren(...data.sort((a, b) => order[a.status] - order[b.status]).map((a) => {
      const li = el('li'), people = a.people || [], minors = people.filter((p) => p.minor), left = a.places - (taken[a.role_id] || 0);
      li.append(el('h3', '', a.kind === 'group' ? `${a.group} (${people.length})` : people[0]?.name || 'Volunteer'),
        el('p', 'myrole__next', { waiting: 'New', accepted: 'Accepted', declined: 'Declined' }[a.status]), el('p', '', `For ${a.role}`));
      people.forEach((p) => li.append(el('p', '', `${p.name}: ${p.level}${p.subjects?.length ? `, ${p.subjects.join(', ')}` : ''}${p.minor ? '. Under 18' : ''}`)));
      if (a.note) li.append(el('p', '', `Their note: ${a.note}`));
      const nav = el('div', 'step__nav'), btn = (t, cls, fn) => { const b = Object.assign(el('button', cls, t), { type: 'button' }); b.addEventListener('click', fn); nav.append(b); };
      if (a.status === 'waiting') {
        let tick = null;
        if (minors.length) {
          const l = el('label', 'opt appl__ok'); tick = Object.assign(el('input'), { type: 'checkbox' });
          l.append(tick, el('span', '', `I have a consent form signed by a parent or guardian for ${minors.map((p) => p.name).join(', ')}`)); li.append(l);
        }
        if (people.length > left) li.append(el('p', '', `Only ${Math.max(0, left)} of ${a.places} places left, so you can't accept ${people.length}.`));
        else btn('Accept', 'btn btn--primary btn--small', () => {
          if (tick && !tick.checked) { err.textContent = `Tick the consent box for ${minors.map((p) => p.name).join(', ')} first. Collect the signed form yourself; don't upload it here.`; err.hidden = false; err.scrollIntoView({ block: 'center' }); return; }
          act(li, 'decide_via_application', { p_app: a.id, p_accept: true, p_consent_held: !!tick });
        });
        btn('Decline', 'btn btn--quiet btn--small', () => act(li, 'decide_via_application', { p_app: a.id, p_accept: false }));
      } else btn('Undo', 'link-btn', () => { if (confirm('Move this back to New?')) act(li, 'centre_reopen_via_application', { p_app: a.id }); });
      li.append(nav);
      return li;
    }));
  }
  await draw();
}
