// Emails a centre's staff when the Student Tutor team says yes or no to it.
// Called by the notify_centre_decision trigger (supabase/migrations/20261201120000_centre_flow.sql),
// with a shared secret in the x-webhook-secret header. Sends through the same provider file as booking emails.
import { sendMail } from "../booking-emails/send.ts";

const SECRET = Deno.env.get("CENTRE_EMAILS_SECRET") ?? "";
const SITE = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function compose(p: { centre: string; decision: string; note?: string }) {
  const note = (p.note ?? "").trim();
  const link = SITE ? `${SITE}/centre.html` : "";
  if (p.decision === "verified") {
    const text = [
      `Good news: ${p.centre} is approved on Student Tutor.`,
      "Your volunteering roles are now visible to students, and you can accept applications.",
      link ? `Open your dashboard: ${link}` : "",
      note ? `A note from our team: ${note}` : "",
    ].filter(Boolean).join("\n\n");
    return { subject: `${p.centre} is approved on Student Tutor`, text,
      html: `<p>Good news: <strong>${esc(p.centre)}</strong> is approved on Student Tutor.</p><p>Your volunteering roles are now visible to students, and you can accept applications.</p>${link ? `<p><a href="${link}">Open your dashboard</a></p>` : ""}${note ? `<p>A note from our team: ${esc(note)}</p>` : ""}` };
  }
  const text = [
    `Thank you for setting up ${p.centre} on Student Tutor. We can't approve it yet, so students can't see your roles.`,
    note ? `Why: ${note}` : "",
    "If something was missing or wrong, reply to this email and we'll look again.",
  ].filter(Boolean).join("\n\n");
  return { subject: `About ${p.centre} on Student Tutor`, text,
    html: `<p>Thank you for setting up <strong>${esc(p.centre)}</strong> on Student Tutor. We can't approve it yet, so students can't see your roles.</p>${note ? `<p>Why: ${esc(note)}</p>` : ""}<p>If something was missing or wrong, reply to this email and we'll look again.</p>` };
}

Deno.serve(async (req) => {
  if (!SECRET || req.headers.get("x-webhook-secret") !== SECRET) return new Response("Not allowed", { status: 401 });
  try {
    const p = await req.json();
    if (!p?.to || !["verified", "declined"].includes(p.decision)) return new Response("Nothing to send", { status: 200 });
    await sendMail({ to: p.to, ...compose(p) });
    return new Response("Sent", { status: 200 });
  } catch (e) {
    console.error("centre-emails failed", e);
    return new Response("Failed", { status: 500 });
  }
});
