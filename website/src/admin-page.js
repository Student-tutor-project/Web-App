// Tutor checks: the Student Tutor team reviews each tutor's report card and approves or rejects them.
// Access = password + TOTP code + a row in admins. The database enforces it (is_admin() needs aal2); this page is only the sign-in UI.
import "./style.css";
import "./centres.css";
import { supabase } from "./supabase.js";
import { examById, ROUTE_LABEL } from "./grades.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fDate = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
const list = $(".admin-list");
let tutors = [], results = [], checks = [], guardianChecks = [], guardianLive = true, verifyLive = true, filter = "pending";
const AGE = { "13-17": "13 to 17", "18+": "18 or older" };
const EMPTY = {
  pending: "No tutors are waiting for a check.",
  approved: "No tutors approved yet.",
  rejected: "No tutors have been turned down.",
  draft: "Every tutor who signed up has sent their profile.",
};

// Sign in is its own step here, separate from the public booking login. Two factors: password, then a TOTP code.
// is_admin() on the server needs the aal2 session this produces, so nothing below works without it.
const IDLE_MS = 15 * 60 * 1000;
let idleTimer;
const armIdle = () => { clearTimeout(idleTimer); idleTimer = setTimeout(signOut, IDLE_MS); };
async function signOut() { clearTimeout(idleTimer); await supabase?.auth.signOut(); location.reload(); }
const msg = (form, t) => { $("[data-msg]", form).textContent = t; };

async function start() {
  if (!supabase) return show("login");
  $$("[data-signout]").forEach((b) => b.addEventListener("click", signOut));
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return show("login");
  await afterPassword();
}

async function afterPassword() {
  const { data: onTeam } = await supabase.rpc("is_admin_account");
  if (!onTeam) return show("denied");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") return enter();
  const { data: f } = await supabase.auth.mfa.listFactors();
  const factor = f?.totp?.[0]; // totp holds verified factors only
  const form = $(".adm-mfa");
  const enroll = $("[data-enroll]");
  if (factor) {
    enroll.hidden = true;
    form.dataset.factor = factor.id;
  } else {
    // first sign in: enrol an authenticator. Clear any half-finished attempt first.
    const { data: all } = await supabase.auth.mfa.listFactors();
    for (const x of all?.all || []) if (x.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Student Tutor team " + Date.now() });
    if (error) { msg(form, "Could not start setup. Try again."); }
    else {
      form.dataset.factor = data.id;
      $("[data-qr]").src = data.totp.qr_code;
      $("[data-secret]").textContent = data.totp.secret;
      enroll.hidden = false;
    }
  }
  show("mfa");
}

async function enter() {
  show("admin");
  $("#adm-out").hidden = false;
  ["click", "keydown"].forEach((e) => document.addEventListener(e, armIdle, { passive: true }));
  armIdle();
  supabase.rpc("admin_log", { p_action: "signin" });
  await load();
}

$(".adm-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  msg(f, "");
  const { error } = await supabase.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  f.password.value = "";
  if (error) return msg(f, "That did not work. Check your details and try again.");
  await afterPassword();
});

$(".adm-mfa").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  msg(f, "");
  const factorId = f.dataset.factor;
  const { data: ch, error: ce } = await supabase.auth.mfa.challenge({ factorId });
  if (ce) return msg(f, "Could not check the code. Try again in a minute.");
  const { error } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code: f.code.value.trim() });
  f.code.value = "";
  if (error) return msg(f, "That code is wrong or expired. Try the next one.");
  await enter();
});

async function load() {
  const [{ data, error }, r, c, g] = await Promise.all([
    supabase.rpc("admin_tutor_profiles"),   // full rows; parents only get public columns
    supabase.from("tutor_results").select("*"),
    supabase.from("report_card_checks").select("*"),
    supabase.from("guardian_checks").select("*"),
  ]);
  if (error) { list.innerHTML = `<li class="admin-empty">${esc(error.message)}</li>`; return; }
  tutors = data; results = r.data || []; checks = c.data || []; verifyLive = !r.error; guardianChecks = g.data || []; guardianLive = !g.error;
  updateCounts();
  await render();
}

function updateCounts() {
  $$("[data-filter-status] .chip").forEach((c) => {
    const n = tutors.filter((t) => t.status === c.dataset.value).length;
    c.textContent = `${c.textContent.replace(/\s\(\d+\)$/, "")} (${n})`;
  });
}

async function filesFor(id) {
  const { data } = await supabase.storage.from("report-cards").list(id, { sortBy: { column: "created_at", order: "asc" } });
  return (data || []).filter((f) => f.name && !f.name.startsWith("."));
}

async function render() {
  const rows = tutors.filter((t) => t.status === filter);
  if (!rows.length) { list.innerHTML = `<li class="admin-empty">${EMPTY[filter]}</li>`; return; }
  const withFiles = await Promise.all(rows.map(async (t) => ({ t, files: await filesFor(t.id) })));
  list.innerHTML = withFiles.map(({ t, files }) => {
    const facts = [
      ["Subjects", t.subjects.join(", ") || "None chosen"],
      ["Levels", t.stages.join(" and ") || "None chosen"],
      ["Rate", `S$${t.rate} an hour`],
      ["Sent for checking", t.submitted_at ? fDate.format(new Date(t.submitted_at)) : "Not yet"],
      ["Age", AGE[t.age_band] || "Not given"],
    ];
    if (t.under_18) {
      facts.push(["Parents see", t.display_name]);
      facts.push(["Guardian", `${t.guardian_name || "Not given"}, ${t.guardian_contact || "no contact"}`]);
      facts.push(["Guardian agrees", t.guardian_consent
        ? `Yes: ${t.guardian_consent_name} agreed through the link on ${fDate.format(new Date(t.guardian_consent_at))}`
        : "No, not yet"]);
      if (guardianLive) {
        const gc = guardianChecks.find((x) => x.tutor_id === t.id && x.contact === t.guardian_contact);
        facts.push(["Guardian confirmed by us", gc
          ? `Yes, by ${gc.method.replace("_", " ")} on ${fDate.format(new Date(gc.confirmed_at))}`
          : `Not yet. The student shares the link themselves, so contact the guardian on ${t.guardian_contact || "their contact"} and ask them to confirm before you approve.`]);
      }
    }
    if (verifyLive) for (const subject of t.subjects) {
      const r = results.find((x) => x.tutor_id === t.id && x.subject === subject);
      facts.push([subject, r
        ? `${examById(r.exam)?.label || r.exam}, ${r.grade}${examById(r.exam)?.marks ? "%" : ""}${r.year ? ` (${r.year})` : ""}: ${r.verified_by_route ? ROUTE_LABEL[r.verified_by_route] : "not checked yet"}`
        : "No result given"]);
    }
    if (t.reviewed_at) facts.push(["Last decision", `${fDate.format(new Date(t.reviewed_at))}${t.review_note ? `: ${t.review_note}` : ""}`]);
    const fileHtml = files.length
      ? files.map((f) => {
          const c = checks.find((x) => x.tutor_id === t.id && x.file_name === f.name);
          const risk = c ? `<span class="review__risk" data-risk="${esc(c.risk)}">AI check: ${esc(c.risk === "unknown" ? "not run" : `${c.risk} risk`)}</span>` : verifyLive ? '<span class="review__risk">AI check: waiting</span>' : "";
          const level = c?.read_out?.level_on_document ? `<li>Level on the card: ${esc(c.read_out.level_on_document)} (tutor says age ${esc(AGE[t.age_band] || "not given")})</li>` : "";
          const why = c && (c.reasons.length || level) ? `<ul class="review__reasons">${level}${c.reasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
          return `<li class="file"><button type="button" class="file__open" data-open="${esc(t.id)}/${esc(f.name)}">${esc(f.name.replace(/^\d+-/, ""))}</button> ${risk}${why}</li>`;
        }).join("")
        + '<li class="review__meta">The AI check only points things out. It can miss a good fake and flag a real card, so read the card yourself.</li>'
      : t.status === "approved"
        ? '<li class="files__empty">Deleted after approval.</li>'
        : results.some((x) => x.tutor_id === t.id) && results.filter((x) => x.tutor_id === t.id).every((x) => x.verified_by_route === "opencerts")
          ? '<li class="files__empty">Not needed: every grade is Verified by SEAB.</li>'
          : '<li class="files__empty review__flag">No report card uploaded.</li>';
    const decide = t.status === "draft"
      ? '<p class="review__meta">This tutor hasn\'t sent their profile for checking yet.</p>'
      : `<label class="field__label" for="note-${t.id}">Note to the tutor${t.status === "pending" ? " (needed if you don't approve)" : ""}</label>
         <textarea id="note-${t.id}" rows="3" maxlength="500" placeholder="For example: the Maths result on the slip doesn't match the A1 in your profile"></textarea>
         <p class="error" role="alert" hidden></p>
         ${t.under_18 && guardianLive && t.status !== "approved" && !guardianChecks.some((x) => x.tutor_id === t.id && x.contact === t.guardian_contact) ? `<div class="review__acts">
           <label class="field__label" for="gm-${t.id}">How you reached the guardian</label>
           <select id="gm-${t.id}" data-gmethod><option value="phone">Phone call</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="in_person">In person</option></select>
           <button type="button" class="btn btn--quiet btn--small" data-confirm-guardian="${t.id}">The guardian confirmed they agreed</button>
         </div>` : ""}
         <div class="review__acts">
           ${t.status !== "approved" ? `<button type="button" class="btn btn--primary btn--small" data-decide="approved" data-id="${t.id}">Approve</button>` : ""}
           ${t.status !== "rejected" ? `<button type="button" class="btn btn--quiet btn--small" data-decide="rejected" data-id="${t.id}">${t.status === "approved" ? "Remove approval" : "Don't approve"}</button>` : ""}
         </div>`;
    return `<li class="review" data-row="${t.id}">
      <div class="review__who">
        <p class="review__name">${esc(t.full_name)}</p>
        <p class="review__meta">${esc(t.school || "School not given")}</p>
        ${t.about ? `<p class="review__about">${esc(t.about)}</p>` : ""}
        <dl class="review__facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd${((k === "Guardian agrees" && !t.guardian_consent) || (k === "Guardian confirmed by us" && v.startsWith("Not yet"))) ? ' class="review__flag"' : ""}>${esc(v)}</dd></div>`).join("")}</dl>
      </div>
      <div class="review__decide">
        <span class="field__label">Report card</span>
        <ul class="files">${fileHtml}</ul>
        ${decide}
      </div>
    </li>`;
  }).join("");
}

$("[data-filter-status]").addEventListener("click", (e) => {
  const c = e.target.closest(".chip"); if (!c) return;
  $$("[data-filter-status] .chip").forEach((x) => x.setAttribute("aria-checked", String(x === c)));
  filter = c.dataset.value;
  render();
});

list.addEventListener("click", async (e) => {
  const open = e.target.closest("[data-open]");
  if (open) {
    const win = window.open("", "_blank");
    const { data } = await supabase.storage.from("report-cards").createSignedUrl(open.dataset.open, 300);
    if (data?.signedUrl && win) win.location = data.signedUrl; else win?.close();
    return;
  }
  const gbtn = e.target.closest("[data-confirm-guardian]");
  if (gbtn) {
    const row = gbtn.closest(".review"), err = $(".error", row);
    gbtn.disabled = true;
    const { error } = await supabase.rpc("confirm_guardian", { p_tutor: gbtn.dataset.confirmGuardian, p_method: $("[data-gmethod]", row).value });
    gbtn.disabled = false;
    if (error) { err.textContent = `That didn't save: ${error.message}. Try again.`; err.hidden = false; return; }
    await load();
    return;
  }
  const btn = e.target.closest("[data-decide]");
  if (!btn) return;
  const row = btn.closest(".review"), err = $(".error", row);
  const note = $("textarea", row).value.trim();
  if (btn.dataset.decide === "rejected" && !note) {
    err.textContent = "Add a note so the tutor knows what to fix."; err.hidden = false; return;
  }
  err.hidden = true;
  btn.disabled = true;
  const { error } = await supabase.rpc("review_tutor", { p_tutor: btn.dataset.id, p_status: btn.dataset.decide, p_note: note });
  btn.disabled = false;
  if (error) { err.textContent = `That didn't save: ${error.message}. Try again.`; err.hidden = false; return; }
  const t = tutors.find((x) => x.id === btn.dataset.id);
  // report cards may carry NRIC numbers: the server deletes them at once on approval
  // (and the daily clean-up catches any it missed)
  let cleanup = "";
  if (btn.dataset.decide === "approved") {
    const { data: del, error: delErr } = await supabase.functions.invoke("report-cards", { body: { action: "purge", tutor: btn.dataset.id } });
    if (delErr || del?.error) {
      // server function not deployed yet: delete from here, as before
      const files = await filesFor(btn.dataset.id);
      const { error: e2 } = files.length ? await supabase.storage.from("report-cards").remove(files.map((f) => `${btn.dataset.id}/${f.name}`)) : {};
      cleanup = e2 ? ` The report card wasn't deleted (${e2.message}); delete it from Supabase Storage.` : files.length ? " Their report card is deleted." : "";
    } else cleanup = del.deleted ? " Their report card is deleted." : "";
  }
  row.innerHTML = `<p class="review__done" role="status">${esc(t?.full_name || "Tutor")} ${btn.dataset.decide === "approved" ? "is approved. Parents can see them now." : "was not approved. They'll see your note."}${esc(cleanup)}</p>`;
  await new Promise((r) => setTimeout(r, 1600));
  await load();
});

// ---------------------------------------------------------------------
// Community centres: make access codes, check centres
// ---------------------------------------------------------------------
const KIND = { community_club: "Community club", family_service_centre: "Family service centre", charity: "Charity", other: "Community organisation" };
const fDay = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short", year: "numeric" });
// A hint for the team, never a pass or a fail: official domains are common for centres, but small groups often use Gmail.
const FREE_MAIL = /@(gmail|yahoo|hotmail|outlook|live|icloud|proton(mail)?)\./i;
function emailHint(email) {
  if (!email) return "";
  if (/@([a-z0-9-]+\.)*gov\.sg$/i.test(email)) return `<span class="ui-tag ui-tag--done">Government address</span>`;
  if (/@([a-z0-9-]+\.)*(org|edu)\.sg$/i.test(email)) return `<span class="ui-tag ui-tag--done">Organisation address</span>`;
  if (FREE_MAIL.test(email)) return `<span class="ui-tag ui-tag--wait">Free mail: check by phone</span>`;
  return "";
}
const centreList = $("[data-centres]"), inviteList = $("[data-invites]"), made = $("[data-made]");

$$("[data-desk]").forEach((b) => b.addEventListener("click", () => {
  $$("[data-desk]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  $$("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.desk; });
  if (b.dataset.desk === "centres") loadCentres();
}));

async function loadCentres() {
  const [c, i] = await Promise.all([supabase.rpc("admin_centres"), supabase.rpc("admin_centre_invites")]);
  if (c.error || i.error) {
    const msg = "Run supabase/migrations/20261201000000_centre_access.sql, then 20261201120000_centre_flow.sql, in the Supabase SQL editor first.";
    centreList.innerHTML = `<li class="admin-empty">${esc(msg)}</li>`; inviteList.innerHTML = ""; return;
  }
  centreList.innerHTML = c.data.length ? c.data.map((o) => `
    <li class="cen-row" data-centre="${o.id}">
      <div class="cen-head"><h3>${esc(o.name)}</h3>
        <span class="ui-tag ${o.status === "verified" ? "ui-tag--done" : "ui-tag--wait"}">${{ verified: "Approved", declined: "Said no", suspended: "Paused" }[o.status] || "Waiting for your answer"}</span></div>
      <p class="cen-meta">${esc(KIND[o.kind] || o.kind)}${o.area ? `, ${esc(o.area)}` : ""} · ${o.roles} ${o.roles === 1 ? "role" : "roles"} · signed up ${fDay.format(new Date(o.created_at))}</p>
      <dl class="cen-facts">
        <div><dt>Staff email</dt><dd>${esc(o.email || "none")} ${emailHint(o.email)}</dd></div>
        <div><dt>UEN or charity no.</dt><dd>${esc(o.registration || "not given")}</dd></div>
        <div><dt>Contact</dt><dd>${esc([o.contact, o.phone].filter(Boolean).join(", ") || "not given")}</dd></div>
        <div><dt>Address</dt><dd>${esc(o.address || "not given")}</dd></div>
      </dl>
      ${o.serves ? `<p class="cen-bio"><strong>Helps:</strong> ${esc(o.serves)}</p>` : ""}
      ${o.description ? `<p class="cen-bio">${esc(o.description)}</p>` : ""}
      ${o.looking_for ? `<p class="cen-bio"><strong>Looking for:</strong> ${esc(o.looking_for)}</p>` : ""}
      ${o.cover_url ? `<img class="cen-photo" alt="Centre photo" src="${esc(o.cover_url)}" loading="lazy" />` : ""}
      ${o.decision_note ? `<p class="cen-meta">Your note: ${esc(o.decision_note)}</p>` : ""}
      <div class="field" ${o.status === "verified" ? "hidden" : ""}>
        <label class="field__label" for="n-${o.id}">Note in the email (optional, shown if you say no)</label>
        <input id="n-${o.id}" data-note maxlength="300" />
      </div>
      <p class="error" role="alert" hidden></p>
      <div class="cen-actions">
        ${o.status !== "verified" ? `<button type="button" class="btn btn--primary btn--small" data-decide-centre="verified">Say yes and email them</button>` : ""}
        ${o.status !== "declined" && o.status !== "verified" ? `<button type="button" class="btn btn--quiet btn--small" data-decide-centre="declined">Say no and email them</button>` : ""}
        ${o.status === "verified" ? `<button type="button" class="btn btn--quiet btn--small" data-centre-status="suspended">Pause this centre</button>` : ""}
        ${o.status === "suspended" ? `<button type="button" class="btn btn--quiet btn--small" data-centre-status="verified">Lift the pause</button>` : ""}
      </div>
    </li>`).join("") : `<li class="admin-empty">No centre has used a code yet.</li>`;
  const STATE = { waiting: "Waiting to be used", used: "Used", expired: "Expired or cancelled" };
  inviteList.innerHTML = i.data.length ? i.data.map((v) => `
    <li class="cen-row" data-invite="${v.id}">
      <div class="cen-head"><h3>${esc(v.centre || v.label || "Unnamed code")}</h3><span class="ui-tag ${v.state === "used" ? "ui-tag--done" : "ui-tag--wait"}">${STATE[v.state]}</span></div>
      <p class="cen-meta">Made ${fDay.format(new Date(v.created_at))} · ${v.state === "used" ? `used ${fDay.format(new Date(v.used_at))}` : `expires ${fDay.format(new Date(v.expires_at))}`}${v.centre && v.label ? ` · made for ${esc(v.label)}` : ""}</p>
      ${v.state === "waiting" ? `<div class="cen-actions"><button type="button" class="btn btn--quiet btn--small" data-revoke="${v.id}">Cancel this code</button></div>` : ""}
    </li>`).join("") : `<li class="admin-empty">No codes yet.</li>`;
}

$(".cen-new").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, err = $(".error", f), btn = $("button[type=submit]", f);
  err.hidden = true; btn.disabled = true;
  const label = f.label.value.trim();
  if (!label) { err.textContent = "Add the centre's name so you remember who it's for."; err.hidden = false; btn.disabled = false; return; }
  const { data, error } = await supabase.rpc("admin_create_centre_code", { p_label: label, p_days: Number(f.days.value) });
  btn.disabled = false;
  if (error) { err.textContent = `That didn't work: ${error.message}`; err.hidden = false; return; }
  const link = `${location.origin}/centre.html?code=${encodeURIComponent(data)}`;
  made.hidden = false;
  made.innerHTML = `
    <p class="cen-made__lead">Code made. It's shown once, so copy it now.</p>
    <p class="cen-made__code" data-code>${esc(data)}</p>
    <p class="cen-made__link">${esc(link)}</p>
    <div class="cen-actions">
      <button type="button" class="btn btn--primary btn--small" data-copy="${esc(link)}">Copy the link</button>
      <button type="button" class="btn btn--quiet btn--small" data-copy="${esc(data)}">Copy just the code</button>
    </div>
    <p class="field__hint">Anyone who holds this code can create the account for ${esc(label)}, once, with any email. Give it to them in person or one to one, not in a group chat.</p>`;
  f.reset();
  await loadCentres();
});

made.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; }
  catch { getSelection().selectAllChildren($("[data-code]", made)); b.textContent = "Select and copy it"; }
});

$('[data-pane="centres"]').addEventListener("click", async (e) => {
  const st = e.target.closest("[data-centre-status]");
  const dc = e.target.closest("[data-decide-centre]");
  const rv = e.target.closest("[data-revoke]");
  if (!st && !rv && !dc) return;
  const row = e.target.closest("li"), err = $(".error", row);
  const b = st || rv || dc; b.disabled = true;
  const { error } = dc
    ? await supabase.rpc("admin_decide_centre", { p_org: row.dataset.centre, p_decision: dc.dataset.decideCentre, p_note: $("[data-note]", row)?.value.trim() || "" })
    : st
    ? await supabase.rpc("admin_set_centre_status", { p_org: row.dataset.centre, p_status: st.dataset.centreStatus })
    : await supabase.rpc("admin_revoke_centre_invite", { p_id: row.dataset.invite });
  b.disabled = false;
  if (error) { if (err) { err.textContent = `That didn't save: ${error.message}`; err.hidden = false; } return; }
  await loadCentres();
});

start();
