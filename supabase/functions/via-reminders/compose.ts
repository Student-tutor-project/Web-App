// The reminder email. It names the date, never "tomorrow": a late or retried email must still be right.
export type Reminder = {
  name: string; title: string; org: string; day: string; start: string; end: string; where: string;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function compose(r: Reminder, site = "") {
  const rows = [["When", `${r.day}, ${r.start} to ${r.end}`], ["Where", r.where], ["With", r.org]].filter(([, v]) => v);
  const hi = `Hi ${r.name}, you're volunteering soon.`;
  const cant = "Can't make it? Tell the organisation now, so they can plan. Open the Volunteer page and find this role under Your sign-ups.";
  const why = "You're getting this because you signed up for this role on Rung.";
  const link = site ? `${site}/roles.html` : "";
  return {
    subject: `Reminder: ${r.title}, ${r.day} at ${r.start}`,
    text: [hi, [r.title, ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n"), cant, link, why].filter(Boolean).join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1f4d;max-width:520px">` +
      `<p>${esc(hi)}</p><h2 style="font-size:20px;margin:24px 0 8px">${esc(r.title)}</h2><table style="font-size:16px;border-collapse:collapse">` +
      rows.map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#5b5d85;vertical-align:top">${k}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("") +
      `</table><p style="margin-top:24px">${esc(cant)}</p>` +
      (link ? `<p><a href="${esc(link)}" style="color:#3F43A3;font-weight:bold">Open your sign-ups</a></p>` : "") +
      `<p style="font-size:13px;color:#5b5d85;margin-top:32px">${esc(why)}</p></div>`,
  };
}
