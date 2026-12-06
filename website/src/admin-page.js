// Team desk: the Student Tutor team makes centre access codes and checks centres.
// Only accounts listed in the admins table get past is_admin(); the database enforces it too.
import "./style.css";
import "./centres.css";
import { supabase } from "./supabase.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });

async function start() {
  if (!supabase) return show("out");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return show("out");
  const { data: ok } = await supabase.rpc("is_admin");
  if (!ok) return show("denied");
  show("admin");
  await loadCentres();
}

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
