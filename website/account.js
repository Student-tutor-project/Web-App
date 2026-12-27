// Your account: a real log in (Supabase), 2FA (admins must, everyone else can opt in),
// backup codes for a lost phone, and a "For admins" section.
// The page only decides what to draw. The database decides what anyone may do:
// every admin function checks is_admin(), which needs the account on the admins list
// AND a session that passed 2FA (see supabase/migrations/20261217000000_admin_2fa.sql).
const SUPABASE_URL = "https://jyznsezzathcxoutpglt.supabase.co";
const SUPABASE_KEY = "sb_publishable_UO-oEjStXmfdChhePoDyiQ_de7VTTZM"; // publishable: safe in the page
// Read the emailed link before the client clears it from the address bar.
const fromLink = new URLSearchParams(location.hash.slice(1));
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fDay = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short", year: "numeric" });

function show(name) {
  $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
  const v = $(`[data-view="${name}"]`);
  $$(".acct__err, .acct__ok", v).forEach((e) => { e.hidden = true; });
  $("h2", v)?.focus();
}
function fail(form, msg) { const e = $(".acct__err", form); e.textContent = msg; e.hidden = false; }
async function busy(form, fn) {
  const btns = $$("button", form); btns.forEach((b) => { b.disabled = true; });
  try { await fn(); } finally { btns.forEach((b) => { b.disabled = false; }); }
}

let recovering = fromLink.get("type") === "recovery", pendingPass = null, isAdmin = false, flash = "";

const totp = async () => ((await sb.auth.mfa.listFactors()).data?.totp || []).find((x) => x.status === "verified");

// Work out which screen to show from the current session.
async function route() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    show("login");
    if (fromLink.has("error")) { fromLink.delete("error"); fail($('[data-view="login"]'), "That email link has expired or was already used. Ask for a new one."); }
    return;
  }
  if (recovering) return show("newpass");
  // Anyone with 2FA on types their code before anything else (the database checks this too).
  const { data: lvl } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (lvl?.nextLevel === "aal2" && lvl.currentLevel !== "aal2") {
    const f = await totp();
    if (f) { verifyFactor = f.id; return show("verify"); }
  }
  const { data: st, error } = await sb.rpc("admin_account_status");
  isAdmin = !error && !!st?.listed;
  if (isAdmin && lvl?.currentLevel !== "aal2") return startEnrol();   // admins must have 2FA
  return showAccount(session, isAdmin);
}

async function showAccount(session, admin) {
  $("[data-email]").textContent = session.user.email;
  const org = await myOrg(session);
  const { data: via } = org ? {} : await sb.rpc("my_via");
  const student = !!(via?.profile || session.user.user_metadata?.volunteer);
  $("[data-student]").hidden = !student;
  $("[data-plain]").hidden = admin || !!org || student;
  $("[data-admin]").hidden = !admin;
  const fl = $("[data-flash]");
  show("account");
  fl.textContent = flash; fl.hidden = !flash; flash = "";
  await draw2fa();
  if (admin) await loadOrgs();
}

// The 2FA box on the account page: off (turn on) or on (new backup codes, turn off).
async function draw2fa() {
  const box = $("[data-2fa]"), f = await totp();
  $(".acct__err", box).hidden = true;
  box.hidden = false;
  $("[data-2fastate]").textContent = f ? "On" : "Off";
  $("[data-2fastate]").classList.toggle("tag--ok", !!f);
  $("[data-2faon]").hidden = !!f;
  $("[data-2fanew]").hidden = !f;
  $("[data-2faoff]").hidden = !f || isAdmin;
  $("[data-2faoff]").textContent = "Turn off 2FA";
  if (!f) { $("[data-2fasay]").textContent = "Add a 6-digit code from your phone each time you log in, so a stolen password isn't enough. Optional, and you can turn it off later."; return; }
  const { data: left } = await sb.rpc("mfa_backup_left");
  $("[data-2fasay]").textContent = `You type a code from your authenticator app each time you log in. Backup codes left: ${left ?? 0} of 8.`
    + (isAdmin ? " Admins must keep 2FA on." : "");
}

// Organisations: finish an application made at sign-up (if any), then show where it stands.
async function myOrg(session) {
  let { data: h } = await sb.rpc("my_org_home");
  const ask = session.user.user_metadata?.org_apply;
  if (!h && ask?.name) {
    await sb.rpc("apply_organisation", { p_name: ask.name, p_contact: ask.contact || "", p_phone: ask.phone || "" });
    ({ data: h } = await sb.rpc("my_org_home"));
  }
  const box = $("[data-org]");
  box.hidden = !h;
  if (!h) return null;
  const STATE = { pending: ["Being checked", "We'll email you once you're approved. Then you can post roles."],
    verified: ["Approved", "Post roles and see them on your calendar."],
    declined: ["Not approved", h.note || "Reply to our email if you think this is a mistake."],
    suspended: ["Paused", "Your roles are hidden for now."] }[h.status] || [h.status, ""];
  $("[data-orgname]").textContent = h.name;
  $("[data-orgstate]").textContent = STATE[0];
  $("[data-orgstate]").classList.toggle("tag--ok", h.status === "verified");
  $("[data-orgsay]").textContent = STATE[1];
  $("[data-orggo]").hidden = h.status !== "verified";
  return h;
}

// ---- Log in, forgot password, new password ----
$('[data-view="login"]').addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  busy(f, async () => {
    const email = f.email.value.trim(), password = f.password.value;
    if (!email || !password) return fail(f, "Enter your email and password.");
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return fail(f, "That email and password don't match. Try again, or reset your password.");
    f.reset();
    await route();
  });
});

// Log in with a one-time emailed code (no password). Only existing accounts get a code.
const codeForm = $('[data-view="codelogin"]');
function resetCode() {
  codeForm.code.value = ""; $("[data-codebox]").hidden = true; $("[data-codebtn]").textContent = "Email me a code";
  $$(".acct__err, .acct__ok", codeForm).forEach((x) => { x.hidden = true; });
}
$("[data-resend]").addEventListener("click", () => { resetCode(); codeForm.requestSubmit(); });
codeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, box = $("[data-codebox]", f), btn = $("[data-codebtn]", f);
  busy(f, async () => {
    $$(".acct__err, .acct__ok", f).forEach((x) => { x.hidden = true; });
    const email = f.email.value.trim();
    if (!email) return fail(f, "Enter your email.");
    if (box.hidden) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (error && /rate|seconds/i.test(error.message)) return fail(f, "Please wait a minute before asking for another code.");
      // Same message whether or not the email has an account, so the form doesn't reveal who has one.
      box.hidden = false; btn.textContent = "Log in"; $(".acct__ok", f).hidden = false; f.code.focus();
      return;
    }
    const token = f.code.value.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(token)) return fail(f, "Type the code from the email.");
    const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
    if (error) return fail(f, "That code didn't work or has expired. Ask for a new one.");
    f.reset(); box.hidden = true; btn.textContent = "Email me a code";
    await route();
  });
});

$('[data-view="forgot"]').addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  busy(f, async () => {
    const email = f.email.value.trim();
    if (!email) return fail(f, "Enter your email.");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/account.html` });
    if (error) return fail(f, "We couldn't send that just now. Wait a minute and try again.");
    $(".acct__ok", f).hidden = false;
  });
});

$('[data-view="newpass"]').addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  busy(f, async () => {
    if (f.password.value.length < 12) return fail(f, "Use at least 12 characters.");
    const { error } = await sb.auth.updateUser({ password: f.password.value });
    if (error && /aal/i.test(error.code || error.message)) {
      // Accounts with 2FA must type a code before changing the password.
      const { data: fs } = await sb.auth.mfa.listFactors();
      verifyFactor = (fs?.totp || []).find((x) => x.status === "verified")?.id;
      if (verifyFactor) { pendingPass = f.password.value; return show("verify"); }
    }
    if (error) return fail(f, error.message);
    recovering = false; f.reset();
    await route();
  });
});

// ---- 2FA: set up once, then a code every log in ----
let enrolFactor = null, verifyFactor = null, enrolling = false;

async function startEnrol() {
  // Clear any half-finished set-up first, so there is only ever one pending QR code.
  const { data: f } = await sb.auth.mfa.listFactors();
  for (const x of (f?.all || []).filter((x) => x.factor_type === "totp" && x.status !== "verified")) {
    await sb.auth.mfa.unenroll({ factorId: x.id });
  }
  $("[data-enrolwhy]").textContent = isAdmin
    ? "Admin accounts need a second check. Each time you log in, you'll also type a 6-digit code from your phone."
    : "Each time you log in, you'll also type a 6-digit code from your phone, so a stolen password isn't enough.";
  const cancel = $("[data-enrolcancel]");
  cancel.textContent = isAdmin ? "Log out" : "Not now";
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Rung ${Date.now().toString(36)}` });
  show("enrol");
  enrolling = true;
  if (error) return fail($('[data-view="enrol"]'), `2FA set-up didn't start: ${error.message}`);
  enrolFactor = data.id;
  const img = new Image(200, 200);
  img.alt = "QR code to scan with your authenticator app";
  img.src = data.totp.qr_code;
  $("[data-qr]").replaceChildren(img);
  $("[data-secret]").textContent = data.totp.secret;
}

async function checkCode(form, factorId) {
  const code = form.code.value.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return fail(form, "Type the 6 digits the app shows.");
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return fail(form, "That code didn't work. Codes change every 30 seconds, so try the newest one.");
  form.reset();
  if (pendingPass) {
    const { error: e2 } = await sb.auth.updateUser({ password: pendingPass });
    pendingPass = null;
    if (e2) { show("newpass"); return fail($('[data-view="newpass"]'), e2.message); }
    recovering = false;
  }
  if (enrolling) { enrolling = false; return showCodes(); }  // just turned on: hand out backup codes
  await route();
}
$('[data-view="enrol"]').addEventListener("submit", (e) => { e.preventDefault(); busy(e.target, () => checkCode(e.target, enrolFactor)); });
$('[data-view="verify"]').addEventListener("submit", (e) => { e.preventDefault(); busy(e.target, () => checkCode(e.target, verifyFactor)); });
$("[data-enrolcancel]").addEventListener("click", async () => {
  enrolling = false;
  if (enrolFactor) await sb.auth.mfa.unenroll({ factorId: enrolFactor }).catch(() => {});
  enrolFactor = null;
  if (isAdmin) { await sb.auth.signOut(); return show("login"); }
  await route();
});

// Backup codes: made right after 2FA is turned on, or on request. Shown once.
let codeText = "";
async function showCodes() {
  const v = $('[data-view="codes"]');
  const { data, error } = await sb.rpc("mfa_new_backup_codes");
  show("codes");
  $("[data-saved]").checked = false;
  if (error) { $("[data-codes]").replaceChildren(); return fail(v, `Backup codes didn't load: ${error.message}. Make new ones from your account page.`); }
  $("[data-codes]").innerHTML = data.map((c) => `<li>${esc(c)}</li>`).join("");
  codeText = `Rung backup codes for ${(await sb.auth.getUser()).data.user?.email || "your account"}\nEach works once. Made ${fDay.format(new Date())}.\n\n${data.join("\n")}\n`;
}
$("[data-copycodes]").addEventListener("click", async (e) => {
  try { await navigator.clipboard.writeText(codeText); e.target.textContent = "Copied"; }
  catch { getSelection().selectAllChildren($("[data-codes]")); e.target.textContent = "Select and copy them"; }
});
$("[data-savecodes]").addEventListener("click", () => {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([codeText], { type: "text/plain" })), download: "rung-backup-codes.txt" });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$("[data-codesdone]").addEventListener("click", async () => {
  const v = $('[data-view="codes"]');
  if ($("[data-codes]").children.length && !$("[data-saved]").checked) return fail(v, "Tick the box once you've saved them. Without them, a lost phone locks you out.");
  codeText = ""; $("[data-codes]").replaceChildren();
  flash = "2FA is on. You'll type a code from your phone each time you log in.";
  await route();
});

// Lost phone: a backup code turns 2FA off, then they can set it up again.
$('[data-view="backup"]').addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  busy(f, async () => {
    const code = f.code.value.trim();
    if (code.replace(/[^a-z0-9]/gi, "").length !== 12) return fail(f, "Backup codes have 12 letters and numbers, like k7m2-q9xp-4tnw.");
    const { data: ok, error } = await sb.rpc("mfa_use_backup_code", { p_code: code });
    if (error) return fail(f, error.message.replace(/^.*exception:\s*/i, ""));
    if (!ok) return fail(f, "That code didn't work. Check it, or try another one.");
    f.reset();
    await sb.auth.refreshSession();
    flash = "That worked. 2FA is now off, and your other backup codes no longer work. Turn it on again with your new phone.";
    await route();
  });
});

// Account page buttons for 2FA.
$("[data-2fa]").addEventListener("click", async (e) => {
  const box = $("[data-2fa]"), b = e.target.closest("button");
  if (!b) return;
  if (b.matches("[data-2faon]")) return startEnrol();
  if (b.matches("[data-2fanew]")) return showCodes();
  if (b.matches("[data-2faoff]")) {
    if (b.textContent !== "Yes, turn it off") { b.textContent = "Yes, turn it off"; $("[data-2fasay]").textContent = "Turn off 2FA? Your password alone will log you in again, and your backup codes stop working."; return; }
    b.disabled = true;
    const f = await totp();
    const { error } = f ? await sb.auth.mfa.unenroll({ factorId: f.id }) : { error: null };
    b.disabled = false;
    if (error) { const er = $(".acct__err", box); er.textContent = `That didn't work: ${error.message}`; er.hidden = false; return; }
    await sb.auth.refreshSession();
    flash = "2FA is off.";
    await route();
  }
});

// ---- Small buttons ----
document.addEventListener("click", async (e) => {
  const go = e.target.closest("[data-go]");
  if (go) { if (go.dataset.go === "codelogin") resetCode(); return show(go.dataset.go); }
  if (e.target.closest("[data-signout]")) { recovering = enrolling = false; pendingPass = null; await sb.auth.signOut(); show("login"); }
});

// ---- For admins: access codes and organisations ----
const KIND = { community_club: "Community club", family_service_centre: "Family service centre", charity: "Charity", other: "Community organisation" };
const FREE_MAIL = /@(gmail|yahoo|hotmail|outlook|live|icloud|proton(mail)?)\./i;
function emailHint(email) {
  if (!email) return "";
  if (/@([a-z0-9-]+\.)*gov\.sg$/i.test(email)) return `<span class="tag tag--ok">Government address</span>`;
  if (/@([a-z0-9-]+\.)*(org|edu)\.sg$/i.test(email)) return `<span class="tag tag--ok">Organisation address</span>`;
  if (FREE_MAIL.test(email)) return `<span class="tag">Free mail: check by phone</span>`;
  return "";
}
const orgList = $("[data-orgs]"), inviteList = $("[data-invites]"), made = $("[data-made]");

async function loadOrgs() {
  const [c, i] = await Promise.all([sb.rpc("admin_centres"), sb.rpc("admin_centre_invites")]);
  if (c.error || i.error) {
    orgList.innerHTML = `<li class="admin__empty">Couldn't load: ${esc((c.error || i.error).message)}</li>`; inviteList.innerHTML = ""; return;
  }
  const STATUS = { verified: "Approved", declined: "Said no", suspended: "Paused" };
  orgList.innerHTML = c.data.length ? c.data.map((o) => `
    <li class="admin__row" data-org="${esc(o.id)}">
      <div class="admin__head"><h4>${esc(o.name)}</h4><span class="tag ${o.status === "verified" ? "tag--ok" : ""}">${STATUS[o.status] || "Waiting for your answer"}</span></div>
      <p class="admin__meta">${esc(KIND[o.kind] || o.kind)}${o.area ? `, ${esc(o.area)}` : ""} · ${o.roles} ${o.roles === 1 ? "role" : "roles"} · signed up ${fDay.format(new Date(o.created_at))}</p>
      <dl class="admin__facts">
        <div><dt>Staff email</dt><dd>${esc(o.email || "none")} ${emailHint(o.email)}</dd></div>
        <div><dt>UEN or charity no.</dt><dd>${esc(o.registration || "not given")}</dd></div>
        <div><dt>Contact</dt><dd>${esc([o.contact, o.phone].filter(Boolean).join(", ") || "not given")}</dd></div>
        <div><dt>Address</dt><dd>${esc(o.address || "not given")}</dd></div>
      </dl>
      ${o.description ? `<p class="admin__meta">${esc(o.description)}</p>` : ""}
      ${o.decision_note ? `<p class="admin__meta">Your note: ${esc(o.decision_note)}</p>` : ""}
      ${o.status !== "verified" ? `<div class="q"><label class="q__l" for="n-${esc(o.id)}">Note in the email<small>Optional, shown if you say no</small></label><input id="n-${esc(o.id)}" data-note maxlength="300" /></div>` : ""}
      <p class="acct__err" role="alert" hidden></p>
      <div class="step__nav">
        ${o.status !== "verified" ? `<button type="button" class="btn btn--primary btn--small" data-decide="verified">Say yes and email them</button>` : ""}
        ${o.status !== "declined" && o.status !== "verified" ? `<button type="button" class="btn btn--quiet btn--small" data-decide="declined">Say no and email them</button>` : ""}
        ${o.status === "verified" ? `<button type="button" class="btn btn--quiet btn--small" data-status="suspended">Pause</button>` : ""}
        ${o.status === "suspended" ? `<button type="button" class="btn btn--quiet btn--small" data-status="verified">Lift the pause</button>` : ""}
      </div>
    </li>`).join("") : `<li class="admin__empty">No organisation has used a code yet.</li>`;
  const STATE = { waiting: "Waiting to be used", used: "Used", expired: "Expired or cancelled" };
  inviteList.innerHTML = i.data.length ? i.data.map((v) => `
    <li class="admin__row" data-invite="${esc(v.id)}">
      <div class="admin__head"><h4>${esc(v.centre || v.label || "Unnamed code")}</h4><span class="tag ${v.state === "used" ? "tag--ok" : ""}">${STATE[v.state] || esc(v.state)}</span></div>
      <p class="admin__meta">Made ${fDay.format(new Date(v.created_at))} · ${v.state === "used" ? `used ${fDay.format(new Date(v.used_at))}` : `expires ${fDay.format(new Date(v.expires_at))}`}</p>
      <p class="acct__err" role="alert" hidden></p>
      ${v.state === "waiting" ? `<div class="step__nav"><button type="button" class="btn btn--quiet btn--small" data-revoke>Cancel this code</button></div>` : ""}
    </li>`).join("") : `<li class="admin__empty">No codes yet.</li>`;
}

$(".admin__new").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  busy(f, async () => {
    $(".acct__err", f).hidden = true;
    const label = f.label.value.trim();
    if (!label) return fail(f, "Add the organisation's name so you remember who it's for.");
    const { data, error } = await sb.rpc("admin_create_centre_code", { p_label: label, p_days: Number(f.days.value) });
    if (error) return fail(f, `That didn't work: ${error.message}`);
    made.hidden = false;
    made.innerHTML = `
      <p><strong>Code made. It's shown once, so copy it now.</strong></p>
      <p class="admin__code" data-code>${esc(data)}</p>
      <div class="step__nav">
        <button type="button" class="btn btn--primary btn--small" data-copy="${esc(data)}">Copy the code</button>
      </div>
      <p class="acct__note">Give it to ${esc(label)} one to one, not in a group chat.</p>`;
    f.reset();
    await loadOrgs();
  });
});

made.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; }
  catch { getSelection().selectAllChildren($("[data-code]", made)); b.textContent = "Select and copy it"; }
});

$("[data-admin]").addEventListener("click", async (e) => {
  const dc = e.target.closest("[data-decide]"), st = e.target.closest("[data-status]"), rv = e.target.closest("[data-revoke]");
  if (!dc && !st && !rv) return;
  const row = e.target.closest("li"), b = dc || st || rv;
  b.disabled = true;
  const { error } = dc
    ? await sb.rpc("admin_decide_centre", { p_org: row.dataset.org, p_decision: dc.dataset.decide, p_note: $("[data-note]", row)?.value.trim() || "" })
    : st
    ? await sb.rpc("admin_set_centre_status", { p_org: row.dataset.org, p_status: st.dataset.status })
    : await sb.rpc("admin_revoke_centre_invite", { p_id: row.dataset.invite });
  b.disabled = false;
  if (error) { const er = $(".acct__err", row); er.textContent = `That didn't save: ${error.message}`; er.hidden = false; return; }
  await loadOrgs();
});

sb.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") { recovering = true; show("newpass"); }
});
route();
