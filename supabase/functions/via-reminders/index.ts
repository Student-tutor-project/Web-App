// Emails students 24 hours before a volunteering session. Called every 5 minutes by run_via_reminders()
// (supabase/migrations/20261231000000_via_reminders.sql) when something is due. The database decides who
// gets one and checks the secret; this only sends and reports back.
import { sendMail } from "../_shared/send.ts";
import { compose } from "./compose.ts";

const URL_ = Deno.env.get("SUPABASE_URL") ?? "";
const KEY = (JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "") as string;
const SITE = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");

async function rpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json", ...(KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${KEY}` }) },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

Deno.serve(async (req) => {
  const p_secret = req.headers.get("x-webhook-secret");
  if (!p_secret) return new Response("Not allowed", { status: 401 });
  // Check before claiming, so nothing is used up while email isn't set up.
  if (!Deno.env.get("RESEND_API_KEY") || !Deno.env.get("EMAIL_FROM")) return new Response("Email is not set up", { status: 503 });
  try {
    const due = await rpc("claim_via_reminders", { p_secret });
    let sent = 0;
    for (const r of due) {
      let p_error: string | null = null;
      try {
        await sendMail({ to: r.to, ...compose(r, SITE), key: `via-reminder/${r.role_id}/${r.user_id}/${r.starts_at}` });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // This key was already used: the email went out, only our note of it was lost.
        if (!msg.includes("invalid_idempotent_request")) p_error = msg;
      }
      if (p_error) console.error("reminder failed", r.role_id, p_error); else sent++;
      await rpc("finish_via_reminder", { p_secret, p_role: r.role_id, p_user: r.user_id, p_starts: r.starts_at, p_error });
      await new Promise((done) => setTimeout(done, 150));   // Resend allows 10 a second
    }
    return Response.json({ due: due.length, sent });
  } catch (e) {
    console.error("via-reminders failed", e);
    return new Response("Failed", { status: 500 });
  }
});
