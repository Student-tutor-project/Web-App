// report-cards: everything the server does with tutors' report cards.
//   check    (tutor)  after an upload: file history, fingerprint, AI reading -> report_card_checks
//   opencert (tutor)  verify a SEAB .opencert file and mark those grades Verified by SEAB
//   purge    (admin)  delete a tutor's files at once, after approval
//   cleanup  (cron)   daily: delete approved tutors' files, files over 30 days old, orphans
// The AI and the file checks only advise. Nothing here approves or rejects a tutor.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { combineRisk, examOf, namesMatch, resultsFromTranscript, scanFile, transcriptRows, type Flag } from "./checks.ts";
import { AI_TYPES, readCard } from "./ai.ts";
import { checkOpenCert } from "./opencert.ts";

const BUCKET = "report-cards";
const DAY = 86_400_000;
const URL_ = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "cleanup") {
      const secret = Deno.env.get("REPORT_CARDS_SECRET");
      if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "not allowed" }, 401);
      return json(await cleanup());
    }

    const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return json({ error: "Log in again and retry." }, 401);

    if (body.action === "check") return json(await check(user.id, String(body.file ?? "")));
    if (body.action === "opencert") return json(await opencert(user.id, body.certificate));
    if (body.action === "purge") {
      const asUser = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
      const { data: admin } = await asUser.rpc("is_admin");
      if (!admin) return json({ error: "not allowed" }, 403);
      return json({ deleted: await purge(String(body.tutor), "approved") });
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(body.action, e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

// ---- check: runs after each upload ----
async function check(tutorId: string, file: string) {
  if (!file || file.includes("/")) return { error: "bad file name" };
  const path = `${tutorId}/${file}`;
  const { data: blob, error } = await db.storage.from(BUCKET).download(path);
  if (error || !blob) return { error: "file not found" };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = blob.type || "application/octet-stream";

  const flags: Flag[] = scanFile(bytes, type);

  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: seen } = await db.from("report_card_fingerprints").select("tutor_id").eq("sha256", sha).maybeSingle();
  if (seen && seen.tutor_id !== tutorId) flags.push({ level: "high", reason: "The same file was uploaded by another account." });
  if (!seen) await db.from("report_card_fingerprints").insert({ sha256: sha, tutor_id: tutorId });

  const [{ data: profile }, { data: claimed }] = await Promise.all([
    db.from("tutor_profiles").select("full_name, age_band").eq("id", tutorId).single(),
    db.from("tutor_results").select("subject, exam, grade, year").eq("tutor_id", tutorId),
  ]);

  let reading = null, aiRisk = null, hasNric = false;
  if (!Deno.env.get("ANTHROPIC_API_KEY")) flags.push({ level: "info", reason: "The AI reading is switched off (no API key), so check the card by eye." });
  else if (!AI_TYPES.has(type)) flags.push({ level: "info", reason: `The AI can't read ${type} files, so check this one by eye.` });
  else {
    try {
      reading = await readCard({ bytes, mediaType: type, accountName: profile?.full_name ?? "", ageBand: profile?.age_band ?? null, claimed: claimed ?? [] });
      aiRisk = reading.risk;
      hasNric = reading.nric_visible;
      if (!reading.is_report_card) flags.push({ level: "high", reason: "The AI doesn't think this is a report card or results slip." });
      if (reading.name_on_document && profile?.full_name && !namesMatch(reading.name_on_document, profile.full_name)) {
        flags.push({ level: "high", reason: `The name on the card (${reading.name_on_document}) doesn't match the account (${profile.full_name}).` });
      }
      for (const m of reading.mismatches) flags.push({ level: "medium", reason: m });
      for (const t of reading.tamper_signs) flags.push({ level: "medium", reason: t });
      if (hasNric) flags.push({ level: "info", reason: "A full NRIC or birth certificate number is visible. We asked the tutor to cover it." });
    } catch (e) {
      flags.push({ level: "info", reason: `The AI reading failed (${e instanceof Error ? e.message : e}), so check the card by eye.` });
    }
  }

  const risk = combineRisk(flags, aiRisk);
  await db.from("report_card_checks").upsert({
    tutor_id: tutorId, file_name: file, risk, has_nric: hasNric, checked_at: new Date().toISOString(),
    reasons: flags.map((f) => f.reason), read_out: reading,
  });
  return { has_nric: hasNric };   // the tutor sees only this; reasons stay with our team
}

// ---- opencert: route 1 ----
async function opencert(tutorId: string, certificate: unknown) {
  if (!certificate || typeof certificate !== "object") return { ok: false, reason: "That isn't an OpenCerts file. It should end in .opencert." };
  const { data: profile } = await db.from("tutor_profiles").select("full_name, subjects, status").eq("id", tutorId).single();
  if (!profile) return { ok: false, reason: "Save your profile first." };
  if (!["draft", "rejected"].includes(profile.status)) return { ok: false, reason: "Your profile is already sent for checking." };

  const r = await checkOpenCert(certificate);
  if (!r.ok) return r;
  if (!namesMatch(r.name, profile.full_name)) {
    return { ok: false, reason: `The name on these results (${r.name}) doesn't match the name on your profile. Use your full name as it appears on your results.` };
  }
  const exam = examOf(r.title);
  if (!exam) return { ok: false, reason: "These are SEAB results, but not O-Level or A-Level ones. Upload your report card instead." };

  const rows = resultsFromTranscript(transcriptRows(r.data), exam, profile.subjects ?? []);
  if (!rows.length) return { ok: false, reason: "None of your subjects reach the grade needed (A2 at O-Level, A at A-Level) on these results." };
  const now = new Date().toISOString();
  const { error } = await db.from("tutor_results").upsert(
    rows.map((x) => ({ tutor_id: tutorId, ...x, year: null, verified_by_route: "opencerts", verified_at: now, verified_by: null })),
    { onConflict: "tutor_id,subject" },
  );
  if (error) throw error;
  return { ok: true, verified: rows };
}

// ---- deletion ----
async function filesOf(tutorId: string) {
  const { data } = await db.storage.from(BUCKET).list(tutorId, { limit: 1000 });
  return (data ?? []).filter((f) => f.name && !f.name.startsWith("."));
}

async function remove(tutorId: string, names: string[], reason: string) {
  if (!names.length) return 0;
  const { error } = await db.storage.from(BUCKET).remove(names.map((n) => `${tutorId}/${n}`));
  if (error) throw error;
  await db.from("report_card_checks").delete().eq("tutor_id", tutorId).in("file_name", names);
  await db.from("report_card_deletions").insert(names.map((file_name) => ({ tutor_id: tutorId, file_name, reason })));
  return names.length;
}

async function purge(tutorId: string, reason: string) {
  return remove(tutorId, (await filesOf(tutorId)).map((f) => f.name), reason);
}

async function cleanup() {
  const { data: folders } = await db.storage.from(BUCKET).list("", { limit: 10_000 });
  const ids = (folders ?? []).map((f) => f.name).filter((n) => /^[0-9a-f-]{36}$/.test(n));
  const { data: profiles } = await db.from("tutor_profiles").select("id, status").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const status = new Map((profiles ?? []).map((p) => [p.id, p.status]));
  let deleted = 0;
  for (const id of ids) {
    const files = await filesOf(id);
    if (!status.has(id)) deleted += await remove(id, files.map((f) => f.name), "account_gone");
    else if (status.get(id) === "approved") deleted += await remove(id, files.map((f) => f.name), "approved");
    else {
      const old = files.filter((f) => Date.now() - new Date(f.created_at ?? 0).getTime() > 30 * DAY).map((f) => f.name);
      deleted += await remove(id, old, "over_30_days");
    }
  }
  await db.from("report_card_fingerprints").delete().lt("first_seen", new Date(Date.now() - 365 * DAY).toISOString());
  return { deleted, folders: ids.length };
}
