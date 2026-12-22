// Online roles. The place is saved as "Online, Zoom" (or just "Online"), so it needs no extra database column.
export const isOnline = (where) => /^Online(,|$)/.test(where || '');
export const onlineAt = (platform) => (platform === 'Other' ? 'Online' : `Online, ${platform}`);
// Only a full https address counts as a join link; anything else gives ''.
export const webLink = (s) => { try { const u = new URL(s); return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : ''; } catch { return ''; } };
export const badge = () => Object.assign(document.createElement('span'), { className: 'onl', textContent: 'Online' });
export const joinLink = (link, title) => {
  const a = Object.assign(document.createElement('a'), { className: 'onl__join', href: webLink(link), target: '_blank', rel: 'noopener noreferrer', textContent: 'Join link' });
  a.setAttribute('aria-label', `Join link for ${title}, opens in a new tab`);
  return a;
};
