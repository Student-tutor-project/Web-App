// The page a parent opens from their link: agree, decline, or withdraw later.
import { consent, answer, onDay } from './consent.js';
const $ = (s) => document.querySelector(s);
const c = consent(), ok = !!c && c.token === new URLSearchParams(location.search).get('t');
const form = $('[data-ask]'), name = $('#p-name'), tick = $('#p-tick');
const bad = (input, id, on) => { $(id).hidden = !on; input.setAttribute('aria-invalid', on); };
document.querySelectorAll('[data-kid]').forEach((n) => { n.textContent = ok ? c.student : ''; });
const view = (focus) => {
  const s = ok ? consent().state : 'none';
  document.querySelectorAll('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== s; });
  $('[data-facts]').hidden = !ok;
  if (s === 'agreed') $('[data-when]').textContent = `${consent().by}, ${onDay(consent())}`;
  if (focus) { $(`section[data-view="${s}"] h1`).focus({ preventScroll: true }); scrollTo({ top: 0 }); }
};
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const n = name.value.trim().replace(/\s+/g, ' ');
  bad(name, '#p-nerr', !n); bad(tick, '#p-terr', !tick.checked);
  if (!n) return name.focus();
  if (!tick.checked) return tick.focus();
  answer('agreed', { by: n }); view(true);
});
name.addEventListener('input', () => bad(name, '#p-nerr', false));
tick.addEventListener('change', () => bad(tick, '#p-terr', false));
$('[data-no]').addEventListener('click', () => { answer('declined'); view(true); });
$('[data-withdraw]').addEventListener('click', () => { answer('withdrawn'); view(true); });
document.querySelectorAll('[data-redo]').forEach((b) => b.addEventListener('click', () => { answer('sent'); form.reset(); view(true); }));
view();
