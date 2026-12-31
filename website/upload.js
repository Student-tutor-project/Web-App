// Pictures people add: an organisation's logo and photos, a tutor's photo and report card. Demo: previews stay in this tab, nothing is uploaded or saved.
const MB = 1024 * 1024;
const rules = {
  logo: { types: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'], size: 2 * MB, what: 'a PNG, JPG, WebP or SVG image', noun: 'Logo' },
  photos: { types: ['image/png', 'image/jpeg', 'image/webp'], size: 5 * MB, what: 'a JPG, PNG or WebP photo', noun: 'Photo' },
  face: { types: ['image/png', 'image/jpeg', 'image/webp'], size: 5 * MB, what: 'a JPG, PNG or WebP photo', noun: 'Photo of you' },
  report: { types: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], size: 10 * MB, what: 'a PDF or a photo', noun: 'Report card', many: 'files' },
};
const pdf = (f) => f.type === 'application/pdf';

document.querySelectorAll('.up').forEach((box) => {
  const kind = box.dataset.up, rule = rules[kind], max = Number(box.dataset.max);
  const input = box.querySelector('input'), list = box.querySelector('.up__list'), pick = box.querySelector('.up__pick');
  const err = box.querySelector('.q__err'), word = pick.querySelector('span'), label = word.textContent;
  const kept = []; // { file, url }

  const say = (msg) => { err.textContent = msg; err.hidden = !msg; };
  const draw = () => {
    list.replaceChildren(...kept.map(({ file, url }, i) => {
      const fig = Object.assign(document.createElement('figure'), { className: 'up__item' });
      const img = pdf(file) ? Object.assign(document.createElement('p'), { className: 'up__pdf', textContent: file.name }) : Object.assign(document.createElement('img'), { src: url, alt: kind === 'logo' ? 'Your logo' : `${rule.noun} ${i + 1}: ${file.name}` });
      const x = Object.assign(document.createElement('button'), { type: 'button', className: 'up__x', textContent: '×' });
      x.setAttribute('aria-label', max === 1 ? `Remove ${rule.noun.toLowerCase()}` : `Remove ${rule.noun.toLowerCase()} ${i + 1}`);
      x.addEventListener('click', () => {
        URL.revokeObjectURL(kept.splice(i, 1)[0].url);
        say(''); draw();
        (list.querySelector('.up__x') || input).focus();
      });
      fig.append(img, x);
      return fig;
    }));
    const full = kept.length >= max;
    pick.hidden = full && max > 1;
    word.textContent = max === 1 && kept.length ? (kind === 'logo' ? 'Change logo' : 'Change photo') : label;
    if (max > 1) pick.querySelector('em').textContent = kept.length ? `${max - kept.length} more allowed` : 'or drop them here';
  };

  const add = (files) => {
    const bad = [];
    for (const file of files) {
      if (!rule.types.includes(file.type)) { bad.push(`${file.name} isn't ${rule.what}.`); continue; }
      if (file.size > rule.size) { bad.push(`${file.name} is over ${rule.size / MB} MB.`); continue; }
      if (max === 1) kept.splice(0).forEach((k) => URL.revokeObjectURL(k.url));
      if (kept.length >= max) { bad.push(`You can add up to ${max} ${rule.many || 'photos'}.`); break; }
      kept.push({ file, url: URL.createObjectURL(file) });
    }
    say(bad.join(' '));
    draw();
    if (!bad.length) box.closest('.q')?.dispatchEvent(new Event('input', { bubbles: true }));
  };

  input.addEventListener('change', () => { add([...input.files]); input.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => pick.addEventListener(t, (e) => { e.preventDefault(); pick.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((t) => pick.addEventListener(t, () => pick.classList.remove('is-over')));
  pick.addEventListener('drop', (e) => { e.preventDefault(); add([...e.dataTransfer.files].slice(0, max === 1 ? 1 : undefined)); });
  box.kept = kept;
});

/* Show them on the "Check your answers" step */
document.addEventListener('summarise', ({ detail: { dl, edit } }) => {
  document.querySelectorAll('.step:not([data-skip]) .up').forEach((box) => {
    const row = document.createElement('div'), dd = document.createElement('dd');
    const noun = rules[box.dataset.up].noun;
    if (box.kept.length) {
      dd.className = 'sum__pics';
      dd.append(...box.kept.map(({ file, url }, i) => (pdf(file) ? Object.assign(document.createElement('span'), { textContent: file.name }) : Object.assign(document.createElement('img'), { src: url, alt: box.kept.length > 1 ? `${noun} ${i + 1}` : noun }))));
    } else dd.textContent = 'None added';
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'link-btn', textContent: 'Change' });
    b.setAttribute('aria-label', `Change ${noun.toLowerCase()}`);
    b.addEventListener('click', () => { edit([...document.querySelectorAll('form.join__form .step')].indexOf(box.closest('.step'))); box.querySelector('input').focus(); });
    row.append(Object.assign(document.createElement('dt'), { textContent: box.dataset.up === 'photos' ? 'Photos' : noun }), dd, b);
    dl.append(row);
  });
});
