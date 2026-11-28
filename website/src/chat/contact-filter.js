// Spots attempts to move a chat off Student Tutor: phone numbers, emails, links, and WhatsApp,
// Telegram or social handles. The database runs the same checks (chat_contact_reason in the
// chat migration) and has the final say; this copy only lets the page explain before sending.
// Keep the two lists in step.

const fold = (s) => s.normalize("NFKC").toLowerCase()
  .replace(/[​-‏⁠﻿]/g, "")          // zero-width characters used to split words
  .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));

const WORD_DIGITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };

const RULES = [
  ["link", /\b(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|sg|net|org|io|me|ly|gg|app|link|co)(\/\S*)?\b/],
  ["email", /[a-z0-9._%+-]+\s*(@|\(at\)|\[at\]|\bat\b)\s*[a-z0-9-]+\s*(\.|\(dot\)|\[dot\]|\bdot\b)\s*[a-z]{2,}/],
  ["app", /\b(whats\s*app|whatsapp|watsapp|wassap|wsap|telegram|tele\s*gram|tele|insta(gram)?|snap\s*chat|discord|tik\s*tok|wechat|line\s*id|signal\s*app|facebook|messenger)\b|\b(wa\.me|t\.me|ig|tg)\b/],
  ["handle", /(^|\s)@[a-z0-9_.]{3,}/],
];

// Eight or more digits once spaces, dots, dashes and brackets are removed, or Singapore mobile
// and home numbers (8 digits starting 3, 6, 8 or 9), with or without +65. Six-digit postal codes pass.
function hasPhone(text) {
  const words = text.replace(/\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => WORD_DIGITS[w]);
  const runs = words.match(/\+?\d[\d\s().\-\/]{6,}\d/g) || [];
  return runs.some((r) => {
    const d = r.replace(/\D/g, "");
    return d.length >= 8 && !/^(19|20)\d{6}$/.test(d);   // allow a written date like 20261128
  });
}

const REASONS = {
  phone: "Phone numbers can't be shared in chat.",
  email: "Email addresses can't be shared in chat.",
  link: "Links can't be shared in chat. Lesson links already sit on the lesson card.",
  app: "Chats stay on Student Tutor, so WhatsApp, Telegram and social apps can't be suggested here.",
  handle: "Usernames for other apps can't be shared in chat.",
};

export function contactProblem(raw) {
  const text = fold(String(raw || ""));
  if (hasPhone(text)) return { kind: "phone", message: REASONS.phone };
  for (const [kind, re] of RULES) if (re.test(text)) return { kind, message: REASONS[kind] };
  return null;
}
