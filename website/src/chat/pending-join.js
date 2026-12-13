// A group invite code kept while someone signs up, confirms their email (which can open a new tab)
// and fills in their volunteer details. Messages joins the group as soon as they're ready.
const KEY = "chat-join";
const DAYS = 7;

export function savePendingJoin(code) {
  try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* private mode: they reopen the link */ }
}

export function pendingJoin() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && Date.now() - v.at < DAYS * 864e5) return v.code;
    localStorage.removeItem(KEY);
  } catch { /* ignore */ }
  return null;
}

export function clearPendingJoin() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
