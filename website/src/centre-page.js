// The centre dashboard: a community centre posts volunteering roles, chooses student
// volunteers (alone or in groups), and confirms the VIA hours they log.
// Live through supabase/migrations/20261130120000_centre_dashboard.sql; ?demo runs the same
// page on sample data in memory. Every write goes through `store`.
import "./style.css";
import "./centres.css";
import "./impact.css";
import { demoData } from "./centre-demo.js";
import { supabase } from "./supabase.js";
import { initAccount } from "./account.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
const fDay = new Intl.DateTimeFormat("en-SG", { weekday: "short", day: "numeric", month: "short" });
const fLong = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "long", year: "numeric" });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const SUBJECTS = ["English", "Maths", "Science", "Chinese", "Malay", "Tamil", "Physics", "Chemistry", "Biology"];
const LEVELS = ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6", "Secondary 1", "Secondary 2", "Secondary 3", "Secondary 4"];
const DAYS = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const TIMES = Array.from({ length: 29 }, (_, i) => { const m = 8 * 60 + i * 30; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; });   // 8 am to 10 pm
const clock = (t) => { const [h, m] = t.split(":").map(Number); const hh = h % 12 || 12; return `${hh}${m ? `.${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const span = (a, b) => { const [x, y] = [clock(a), clock(b)]; return x.slice(-2) === y.slice(-2) ? `${x.slice(0, -3)} to ${y}` : `${x} to ${y}`; };
const hoursOf = (a, b) => { const m = (t) => { const [h, mm] = t.split(":").map(Number); return h * 60 + mm; }; return Math.max(0, (m(b) - m(a)) / 60); };
const hrs = (n) => `${String(n).replace(/\.0$/, "")} ${n === 1 ? "hour" : "hours"}`;
const levelRange = (ls) => {
  if (!ls.length) return "";
  const sorted = LEVELS.filter((l) => ls.includes(l));
  if (sorted.length === 1) return sorted[0];
  const [a, b] = [sorted[0], sorted[sorted.length - 1]];
  return a.split(" ")[0] === b.split(" ")[0] ? `${a} to ${b.split(" ")[1]}` : `${a} to ${b}`;
};

// ---------------------------------------------------------------------
// The store: the demo keeps everything in memory for this tab
// ---------------------------------------------------------------------
const DEMO = new URLSearchParams(location.search).has("demo");
let db = null;

// The kinds of centre, in the words the dashboard shows.
const KIND = { community_club: "Community club", family_service_centre: "Family service centre", charity: "Charity", other: "Community organisation" };
const KINDS = Object.entries(KIND);

// The demo keeps everything in memory for this tab.
function demoStore() {
  return {
    load: async () => (db = demoData()),
    saveRole: async (role) => {
      if (role.id) Object.assign(db.roles.find((r) => r.id === role.id), role);
      else { role.id = `r${Date.now()}`; db.roles.unshift({ ...role }); }
      return role.id;
    },
    saveProfile: async (p) => { Object.assign(db.centre, p, { type: KIND[p.kind] }); },
    setCover: async (url) => { db.centre.cover = url; },
    uploadImage: async (file) => URL.createObjectURL(file),
    setRoleImage: async (id, url) => { const r = db.roles.find((x) => x.id === id); if (r) r.image = url; },
    claim: async () => { throw new Error("The demo can't use a real code. Ask our team for one, then sign in to claim it."); },
    checkCode: async () => { throw new Error("The demo can't check a real code."); },
    setRoleStatus: async (id, status) => { db.roles.find((r) => r.id === id).status = status; },
    decide: async (id, status) => { db.applications.find((a) => a.id === id).status = status; },
    setChildren: async (sessionId, n) => { db.sessions.find((s) => s.id === sessionId).children = n; },
    setHours: async (ids, status) => db.sessions.flatMap((s) => s.entries).filter((e) => ids.includes(e.id)).forEach((e) => { e.status = status; }),
  };
}

// The live dashboard: one call loads everything; every write goes through a function in
// supabase/migrations/20261130120000_centre_dashboard.sql.
function liveStore() {
  const call = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  return {
    load: async () => { db = fromDashboard(await call("centre_dashboard")); },
    saveRole: async (role) => {
      return await call("save_via_role", {
        p_id: role.id || null, p_title: role.title, p_what: role.what, p_subjects: role.subjects,
        p_levels: role.levels, p_day: role.day, p_start: role.start, p_end: role.end,
        p_starts_on: role.startsOn, p_mode: role.where, p_room: role.room, p_places: role.places,
        p_min_age: role.minAge, p_status: role.status,
      });
    },
    setRoleStatus: (id, status) => call("set_via_role_status", { p_role: id, p_status: status }),
    decide: (id, status, consent = false) => status === "waiting"
      ? call("centre_reopen_via_application", { p_app: id })
      : call("decide_via_application", { p_app: id, p_accept: status === "accepted", p_consent_held: !!consent }),
    setChildren: (sessionId, n) => {
      const [role, date] = sessionId.split(":");
      return call("centre_set_children", { p_role: role, p_date: date, p_children: n });
    },
    setHours: (ids, status) => call("centre_decide_hours", { p_ids: ids, p_status: status }),
    saveProfile: async (p) => {
      await call("save_centre_profile", {
        p_name: p.name, p_kind: p.kind, p_address: p.address, p_area: p.area,
        p_registration: p.registration, p_description: p.description,
        p_contact: p.contact, p_phone: p.phone,
      });
      await call("save_centre_extras", { p_serves: p.serves, p_looking: p.lookingFor });   // 20261201120000_centre_flow.sql
    },
    setCover: (url) => call("set_centre_cover", { p_url: url }),
    claim: async (f) => {
      const id = await call("claim_centre_invite", {
        p_code: f.code, p_name: f.name, p_kind: f.kind, p_contact: f.contact,
        p_phone: f.phone, p_address: f.address, p_area: f.area,
        p_registration: f.registration, p_description: f.description,
      });
      if (f.serves || f.looking) await call("save_centre_extras", { p_serves: f.serves, p_looking: f.looking });
      return id;
    },
    checkCode: async (code) => !!(await call("check_centre_code", { p_code: code })),
    uploadImage: async (file) => {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${db.centre.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("centre-media")
        .upload(path, file, { cacheControl: "31536000", contentType: file.type });
      if (error) throw error;
      return supabase.storage.from("centre-media").getPublicUrl(path).data.publicUrl;
    },
    setRoleImage: (id, url) => call("set_via_role_image", { p_role: id, p_url: url }),
  };
}

// The dashboard payload, in the same shape the demo data uses, so every render path is shared.
function fromDashboard(d) {
  const org = d?.org || {};
  const people = (a) => a.people || [];
  return {
    centre: {
      id: org.id, kind: org.kind,
      name: org.name || "", type: KIND[org.kind] || "Community organisation",
      description: org.description || "", area: org.area || "", serves: org.serves || "", cover: org.cover_url || "", lookingFor: org.looking_for || "", note: org.decision_note || "",
      address: org.address || "", registration: org.registration || "",
      contact: org.contact || "", phone: org.phone || "",
      status: org.status, verifiedAt: org.verified_at, conductAt: org.verified_at,
    },
    roles: (d?.roles || []).map((r) => ({
      id: r.id, title: r.title, what: r.what, subjects: r.subjects || [], levels: r.levels || [],
      day: r.day, start: String(r.start).slice(0, 5), end: String(r.end).slice(0, 5),
      startsOn: r.starts_on, where: r.where, room: r.room || "", places: r.places,
      minAge: r.min_age, status: r.status, image: r.image_url || "",
    })),
    applications: (d?.applications || []).map((a) => ({
      id: a.id, roleId: a.role_id, kind: a.kind, name: a.lead || people(a)[0]?.name || "",
      members: people(a).map((p) => p.name), level: people(a)[0]?.level || "",
      subjects: [...new Set(people(a).flatMap((p) => p.subjects || []))],
      under18: people(a).some((p) => p.minor), note: a.note || "",
      appliedAt: a.created_at, status: a.status,
    })),
    sessions: (d?.sessions || []).map((s) => ({
      id: `${s.role_id}:${s.date}`, roleId: s.role_id, date: s.date, children: s.children,
      entries: (s.entries || []).map((e) => ({ id: e.id, name: e.name, hours: Number(e.hours), status: e.status })),
    })),
  };
}

const store = DEMO ? demoStore() : supabase ? liveStore() : null;

const roleOf = (id) => db.roles.find((r) => r.id === id);
const people = (a) => (a.kind === "group" ? a.members.length : 1);
const filled = (role) => db.applications.filter((a) => a.roleId === role.id && a.status === "accepted").reduce((n, a) => n + people(a), 0);
const waitingApps = () => db.applications.filter((a) => a.status === "waiting");
const waitingHours = () => db.sessions.flatMap((s) => s.entries).filter((e) => e.status === "logged");

let toastTimer;
function toast(msg) {
  const t = $(".cd-toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}

// ---------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------
let tab = "roles";
function setTab(name, focus = false) {
  tab = name;
  $$(".cd-tabs [role=tab]").forEach((b) => {
    const on = b.dataset.tab === name;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  });
  $$("[data-panel]").forEach((p) => { p.hidden = p.dataset.panel !== name; });
  history.replaceState(null, "", `${location.search}#${name}`);
}
$(".cd-tabs").addEventListener("click", (e) => { const b = e.target.closest("[role=tab]"); if (b) setTab(b.dataset.tab); });
$(".cd-tabs").addEventListener("keydown", (e) => {
  const tabs = $$(".cd-tabs [role=tab]"), i = tabs.findIndex((b) => b.dataset.tab === tab);
  const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  setTab(tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
});

function renderCounts() {
  const a = waitingApps().length, h = waitingHours().length;
  $('[data-count="apps"]').textContent = a || "";
  $('[data-count="hours"]').textContent = h || "";
  $('[data-count="apps"]').setAttribute("aria-label", a ? `${a} waiting` : "");
  $('[data-count="hours"]').setAttribute("aria-label", h ? `${h} to confirm` : "");
}

function renderAll() {
  renderCounts();
  renderRoles();
  renderApps();
  renderHours();
  renderImpact();
  renderCentre();
}

// ---------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------
const STATUS = { open: ["Open", "ui-tag--open"], draft: ["Draft", "ui-tag--wait"], closed: ["Closed", "ui-tag--wait"] };

function renderRoles() {
  const p = $('[data-panel="roles"]');
  if (!db.roles.length) {
    p.innerHTML = `<div class="cd-empty"><h2>Post your first role</h2><p>Say what you need, and checked students can start applying today.</p><button type="button" class="btn btn--primary" data-new-role>Post a role</button></div>`;
    return;
  }
  const order = { open: 0, draft: 1, closed: 2 };
  const rows = [...db.roles].sort((a, b) => order[a.status] - order[b.status]).map((r) => {
    const n = filled(r), waiting = waitingApps().filter((a) => a.roleId === r.id).length;
    const [label, cls] = STATUS[r.status];
    return `<li class="cd-row">
      <div class="cd-row__main">
        <h3 class="cd-row__title">${esc(r.title)}</h3>
        <p class="cd-row__meta">${esc(r.day)}, ${span(r.start, r.end)} · ${esc(r.subjects.join(", "))} · ${esc(levelRange(r.levels))}</p>
      </div>
      <div class="cd-row__places">
        <span class="ui-meter" style="--fill:${Math.min(1, n / r.places)}" aria-hidden="true"></span>
        <span>${n} of ${r.places} filled</span>
        ${waiting ? `<button type="button" class="cd-link" data-goto="apps">${plural(waiting, "application")} waiting</button>` : ""}
      </div>
      <span class="ui-tag ${cls}">${label}</span>
      <div class="cd-row__actions">
        <button type="button" class="btn btn--quiet btn--small" data-edit="${r.id}">Edit</button>
        ${r.status === "open" ? `<button type="button" class="btn btn--quiet btn--small" data-close="${r.id}">Close</button>`
          : `<button type="button" class="btn btn--quiet btn--small" data-open="${r.id}">Reopen</button>`}
      </div>
    </li>`;
  }).join("");
  p.innerHTML = `<ul class="cd-list">${rows}</ul>`;
}

$('[data-panel="roles"]').addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.edit) return openEditor(roleOf(b.dataset.edit));
  if (b.dataset.goto) return setTab(b.dataset.goto);
  if (b.dataset.close) { await store.setRoleStatus(b.dataset.close, "closed"); toast(`${roleOf(b.dataset.close).title} is closed. Students can't apply, and accepted volunteers keep their place.`); }
  if (b.dataset.open) { await store.setRoleStatus(b.dataset.open, "open"); toast(`${roleOf(b.dataset.open).title} is open again.`); }
  renderAll();
});

// ---------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------
let confirming = null;   // the under-18 application whose consent box is showing

function appRow(a, decided) {
  const r = roleOf(a.roleId);
  const who = a.kind === "group"
    ? `<h3 class="cd-row__title">Group of ${a.members.length}, led by ${esc(a.name)}</h3><p class="cd-row__members">${esc(a.members.join(", "))}</p>`
    : `<h3 class="cd-row__title">${esc(a.name)}</h3>`;
  const tags = a.under18 ? `<span class="ui-tag">Under 18</span>` : "";
  let actions;
  if (decided) {
    actions = `<span class="ui-tag ${a.status === "accepted" ? "ui-tag--done" : "ui-tag--wait"}">${a.status === "accepted" ? "Accepted" : "Declined"}</span>
      <button type="button" class="cd-link" data-undo="${a.id}">Undo</button>`;
  } else if (confirming === a.id) {
    actions = "";
  } else {
    actions = `<button type="button" class="btn btn--primary btn--small" data-accept="${a.id}">${a.kind === "group" ? "Accept group" : "Accept"}</button>
      <button type="button" class="btn btn--quiet btn--small" data-decline="${a.id}">Decline</button>`;
  }
  const consent = confirming === a.id ? `
    <form class="cd-consent" data-consent="${a.id}">
      <label class="cd-check"><input type="checkbox" name="ok" />
        <span>We hold a consent form signed by a parent or guardian for ${a.kind === "group" ? "each student in this group who is under 18" : esc(a.name)}.</span></label>
      <p class="error" role="alert" hidden></p>
      <div class="cd-consent__actions">
        <button type="submit" class="btn btn--primary btn--small">${a.kind === "group" ? "Accept group" : `Accept ${esc(a.name)}`}</button>
        <button type="button" class="btn btn--quiet btn--small" data-cancel-consent>Cancel</button>
      </div>
    </form>` : "";
  return `<li class="cd-row cd-row--app${decided ? " is-decided" : ""}">
    <div class="cd-row__main">
      ${who}
      <p class="cd-row__meta">${esc(a.level)} · ${esc(a.subjects.join(", "))} · applied ${fDay.format(new Date(a.appliedAt))}</p>
      ${a.note && !decided ? `<blockquote class="cd-row__note">${esc(a.note)}</blockquote>` : ""}
    </div>
    <div class="cd-row__tags">${tags}</div>
    <div class="cd-row__actions">${actions}</div>
    ${consent}
    ${decided ? "" : `<p class="cd-row__role">For <strong>${esc(r.title)}</strong> · ${filled(r)} of ${r.places} places filled</p>`}
  </li>`;
}

function renderApps() {
  const p = $('[data-panel="apps"]');
  const waiting = waitingApps();
  const decided = db.applications.filter((a) => a.status !== "waiting").slice(-6).reverse();
  p.innerHTML = `
    <div class="cd-section">
      <h2 class="cd-section__h">Waiting for you</h2>
      ${waiting.length ? `<ul class="cd-list">${waiting.map((a) => appRow(a, false)).join("")}</ul>`
        : `<p class="cd-quiet">No applications waiting. New ones appear here, and we email you when they arrive.</p>`}
    </div>
    <div class="cd-section">
      <h2 class="cd-section__h">Decided</h2>
      ${decided.length ? `<ul class="cd-list cd-list--quiet">${decided.map((a) => appRow(a, true)).join("")}</ul>`
        : `<p class="cd-quiet">Volunteers you accept or decline are listed here.</p>`}
    </div>
    <p class="cd-fine">You see each student's first name, level and subjects. Their contact details, school and age stay private. You talk to volunteers at your centre.</p>`;
  if (confirming) $(`[data-consent="${confirming}"] input`, p)?.focus();
}

async function accept(a, consent = false) {
  const r = roleOf(a.roleId);
  await store.decide(a.id, "accepted", consent);
  confirming = null;
  const over = filled(r) - r.places;
  toast(`${a.kind === "group" ? `${a.name}'s group is` : `${a.name} is`} in. ${over > 0 ? `That's ${plural(over, "volunteer")} more than you asked for, which is fine if you have room.` : "They'll see the room and the first date now."}`);
  renderAll();
}

$('[data-panel="apps"]').addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const a = db.applications.find((x) => x.id === (b.dataset.accept || b.dataset.decline || b.dataset.undo));
  if (b.dataset.accept) {
    if (a.under18) { confirming = a.id; renderApps(); return; }
    return accept(a);
  }
  if (b.dataset.decline) { await store.decide(a.id, "declined"); toast(`Declined. ${a.kind === "group" ? "The group sees" : `${a.name} sees`} that the places are taken, with no reason given.`); }
  if (b.dataset.undo) { await store.decide(a.id, "waiting"); toast("Moved back to waiting."); }
  if (b.hasAttribute("data-cancel-consent")) confirming = null;
  renderAll();
});
$('[data-panel="apps"]').addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, a = db.applications.find((x) => x.id === f.dataset.consent);
  if (!f.ok.checked) { const err = $(".error", f); err.textContent = "Tick the box once you have the signed form. You can't accept a student under 18 without it."; err.hidden = false; return; }
  accept(a, true);
});

// ---------------------------------------------------------------------
// Hours
// ---------------------------------------------------------------------
function renderHours() {
  const p = $('[data-panel="hours"]');
  const pending = db.sessions.filter((s) => s.entries.some((e) => e.status === "logged")).sort((a, b) => a.date.localeCompare(b.date));
  const done = db.sessions.flatMap((s) => s.entries.filter((e) => e.status === "confirmed").map((e) => ({ ...e, s })));
  const total = done.reduce((n, e) => n + e.hours, 0);
  const block = (s) => {
    const r = roleOf(s.roleId), open = s.entries.filter((e) => e.status === "logged"), planned = hoursOf(r.start, r.end);
    return `<li class="cd-session">
      <div class="cd-session__head">
        <div><h3 class="cd-row__title">${esc(r.title)}</h3><p class="cd-row__meta">${fDay.format(new Date(s.date))}, ${span(r.start, r.end)}</p></div>
        ${open.length > 1 ? `<button type="button" class="btn btn--primary btn--small" data-confirm="${open.map((e) => e.id).join(",")}">Confirm all ${open.length}</button>` : ""}
      </div>
      <label class="cd-kids"><span>Children who came</span>
        <input type="number" inputmode="numeric" min="0" max="200" step="1" value="${s.children ?? ""}" placeholder="0" data-children="${s.id}" /></label>
      <ul class="cd-entries">${open.map((e) => `<li class="cd-entry">
        <span class="cd-entry__name">${esc(e.name)}</span>
        <span class="cd-entry__hrs">${hrs(e.hours)}${e.hours !== planned ? ` <span class="cd-entry__diff">(session is ${hrs(planned)})</span>` : ""}</span>
        <span class="cd-entry__actions">
          <button type="button" class="btn btn--quiet btn--small" data-confirm="${e.id}">Confirm</button>
          <button type="button" class="cd-link" data-reject="${e.id}">Not right</button>
        </span></li>`).join("")}</ul>
    </li>`;
  };
  p.innerHTML = `
    <div class="cd-section">
      <h2 class="cd-section__h">Waiting for you to confirm</h2>
      ${pending.length ? `<ul class="cd-list cd-list--sessions">${pending.map(block).join("")}</ul>`
        : `<p class="cd-quiet">All caught up. When students log a session, it appears here.</p>`}
    </div>
    <div class="cd-section">
      <h2 class="cd-section__h">Confirmed</h2>
      ${done.length ? `<p class="cd-total"><strong>${hrs(total)}</strong> confirmed by your centre, across ${plural(new Set(done.map((e) => e.name)).size, "student")}.</p>
        <ul class="cd-list cd-list--quiet">${done.map((e) => `<li class="cd-entry"><span class="cd-entry__name">${esc(e.name)}</span><span class="cd-entry__hrs">${hrs(e.hours)}</span><span class="cd-row__meta">${esc(roleOf(e.s.roleId).title)}, ${fDay.format(new Date(e.s.date))}</span></li>`).join("")}</ul>`
        : `<p class="cd-quiet">Hours you confirm are listed here. Students can print them for their school.</p>`}
    </div>
    <p class="cd-fine">Only your centre can confirm hours. Students can't change an entry once you've confirmed it.</p>`;
}

$('[data-panel="hours"]').addEventListener("change", async (e) => {
  const i = e.target.closest("[data-children]");
  if (!i) return;
  const n = i.value === "" ? null : Math.max(0, Math.min(200, Math.round(Number(i.value))));
  await store.setChildren(i.dataset.children, n);
  renderImpact();
});

$('[data-panel="hours"]').addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.confirm) {
    const ids = b.dataset.confirm.split(",");
    await store.setHours(ids, "confirmed");
    toast(ids.length > 1 ? `Confirmed ${ids.length} entries.` : "Confirmed.");
  }
  if (b.dataset.reject) { await store.setHours([b.dataset.reject], "rejected"); toast("Sent back. The student sees it wasn't confirmed and can log it again with the right hours."); }
  renderAll();
});

// ---------------------------------------------------------------------
// Impact: the numbers a centre can show its funders. Counts only, never a child's name.
// ---------------------------------------------------------------------
function impact() {
  const ss = db.sessions.slice().sort((a, b) => a.date.localeCompare(b.date));
  const confirmed = ss.flatMap((s) => s.entries.filter((e) => e.status === "confirmed").map((e) => ({ ...e, s })));
  const counted = ss.filter((s) => Number.isFinite(s.children));
  const kids = counted.reduce((n, s) => n + s.children, 0);
  const byRole = db.roles.map((r) => {
    const rs = ss.filter((s) => s.roleId === r.id), rc = rs.filter((s) => Number.isFinite(s.children));
    return { r, sessions: rs.length, hours: confirmed.filter((e) => e.s.roleId === r.id).reduce((n, e) => n + e.hours, 0),
      volunteers: new Set(rs.flatMap((s) => s.entries.map((e) => e.name))).size, kids: rc.reduce((n, s) => n + s.children, 0), counted: rc.length };
  }).filter((x) => x.sessions);
  return { ss, from: ss[0]?.date, to: ss.at(-1)?.date, sessions: ss.length, hours: confirmed.reduce((n, e) => n + e.hours, 0),
    volunteers: new Set(ss.flatMap((s) => s.entries.map((e) => e.name))).size, kids, counted: counted.length,
    avg: counted.length ? kids / counted.length : 0, byRole };
}
const num = (n) => String(Math.round(n * 10) / 10);

function summaryText(m) {
  return `${db.centre.name}, volunteer tuition with Student Tutor, ${fLong.format(new Date(m.from))} to ${fLong.format(new Date(m.to))}: `
    + `${plural(m.sessions, "session")} run, ${hrs(m.hours)} of volunteer tuition confirmed by our staff, from ${plural(m.volunteers, "student volunteer")}. `
    + (m.counted ? `${m.kids} child attendances across ${plural(m.counted, "session")} where we counted, about ${num(m.avg)} children a session. ` : "")
    + `No child's name or family details are recorded.`;
}

function renderImpact() {
  const p = $('[data-panel="impact"]'), m = impact();
  if (!m.sessions) { p.innerHTML = `<p class="cd-quiet">Once your first session runs, its numbers appear here, ready for your funders.</p>`; return; }
  p.innerHTML = `
    <div class="cd-section">
      <h2 class="cd-section__h">${fLong.format(new Date(m.from))} to ${fLong.format(new Date(m.to))}</h2>
      <dl class="im-figs">
        <div class="im-fig im-fig--lead"><dt>Child attendances</dt><dd>${m.kids}</dd><p>about ${num(m.avg)} a session, counted in ${plural(m.counted, "session")}</p></div>
        <div class="im-fig"><dt>Volunteer hours confirmed</dt><dd>${num(m.hours)}</dd></div>
        <div class="im-fig"><dt>Sessions run</dt><dd>${m.sessions}</dd></div>
        <div class="im-fig"><dt>Student volunteers</dt><dd>${m.volunteers}</dd></div>
      </dl>
      ${m.counted < m.sessions ? `<p class="cd-fine">${plural(m.sessions - m.counted, "session")} has no head count yet. Add it on the Hours tab when you confirm that session.</p>`.replace("sessions has", "sessions have") : ""}
    </div>
    <div class="cd-section">
      <h2 class="cd-section__h">By role</h2>
      <div class="im-table-wrap"><table class="im-table">
        <thead><tr><th scope="col">Role</th><th scope="col">Sessions</th><th scope="col">Volunteers</th><th scope="col">Hours confirmed</th><th scope="col">Child attendances</th></tr></thead>
        <tbody>${m.byRole.map((x) => `<tr><th scope="row">${esc(x.r.title)}</th><td data-label="Sessions">${x.sessions}</td><td data-label="Volunteers">${x.volunteers}</td><td data-label="Hours confirmed">${num(x.hours)}</td><td data-label="Child attendances">${x.counted ? x.kids : "Not counted"}</td></tr>`).join("")}</tbody>
      </table></div>
    </div>
    <div class="cd-section">
      <h2 class="cd-section__h">For your funders</h2>
      <p class="im-summary" data-summary>${esc(summaryText(m))}</p>
      <div class="im-actions">
        <button type="button" class="btn btn--primary btn--small" data-copy-summary>Copy this summary</button>
        <button type="button" class="btn btn--quiet btn--small" data-download-csv>Download sessions (CSV)</button>
      </div>
      <p class="cd-fine">The summary holds counts only. The CSV lists volunteers by first name so funders can see who taught. Children never appear in either.</p>
    </div>`;
}

$('[data-panel="impact"]').addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const m = impact();
  if (b.hasAttribute("data-copy-summary")) {
    try { await navigator.clipboard.writeText(summaryText(m)); toast("Copied. Paste it into your report or grant form."); }
    catch { toast("Couldn't copy here. Select the text and copy it yourself."); }
  }
  if (b.hasAttribute("data-download-csv")) {
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date", "Role", "Volunteers", "Volunteer hours confirmed", "Children who came"]]
      .concat(m.ss.map((s) => [s.date.slice(0, 10), roleOf(s.roleId).title, s.entries.map((x) => x.name).join(", "),
        s.entries.filter((x) => x.status === "confirmed").reduce((n, x) => n + x.hours, 0), s.children ?? ""]));
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "volunteer-sessions.csv" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
});

// ---------------------------------------------------------------------
// Centre details
// ---------------------------------------------------------------------
function renderCentre() {
  const c = db.centre;
  $('[data-panel="centre"]').innerHTML = `
    <form class="cd-profile" novalidate>
      <div class="cd-profile__grid">
        <div class="field"><label class="field__label" for="cp-name">Centre name</label><input id="cp-name" name="name" maxlength="120" value="${esc(c.name)}" /></div>
        <div class="field"><label class="field__label" for="cp-kind">Kind of centre</label>
          <select id="cp-kind" name="kind">${KINDS.map(([v, l]) => `<option value="${v}"${c.kind === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="field"><label class="field__label" for="cp-area">Area</label><input id="cp-area" name="area" maxlength="60" value="${esc(c.area || "")}" /></div>
        <div class="field"><label class="field__label" for="cp-address">Address</label><input id="cp-address" name="address" maxlength="160" value="${esc(c.address || "")}" /></div>
        <div class="field"><label class="field__label" for="cp-reg">UEN or charity number</label><input id="cp-reg" name="registration" maxlength="40" value="${esc(c.registration || "")}" /></div>
        <div class="field"><label class="field__label" for="cp-phone">Phone</label><input id="cp-phone" name="phone" maxlength="30" value="${esc(c.phone || "")}" /></div>
        <div class="field"><label class="field__label" for="cp-contact">Main contact</label><input id="cp-contact" name="contact" maxlength="80" value="${esc(c.contact || "")}" /></div>
      </div>
      <div class="field">
        <label class="field__label" for="cp-bio">About your centre</label>
        <textarea id="cp-bio" name="description" rows="5" maxlength="600">${esc(c.description || "")}</textarea>
        <span class="field__hint">Volunteers see this on your role cards: who you help, the room, and how a session usually runs.</span>
      </div>
      <div class="field">
        <label class="field__label" for="cp-serves">Children you help</label>
        <input id="cp-serves" name="serves" maxlength="120" placeholder="Primary 3 to 6 children from families in Ubi" value="${esc(c.serves || "")}" />
        <span class="field__hint">One line on the age group and who they are. It sits above your bio on every role card.</span>
      </div>
      <div class="field">
        <label class="field__label" for="cp-looking">What you're looking for</label>
        <textarea id="cp-looking" name="looking" rows="4" maxlength="400" placeholder="The agenda, and the kind of volunteers you need.">${esc(c.lookingFor || "")}</textarea>
        <span class="field__hint">What a session looks like and who would fit. Volunteers read this before they apply.</span>
      </div>
      <div class="field">
        <label class="field__label" for="cp-cover">Photo of your centre</label>
        <input id="cp-cover" name="cover" type="file" accept="image/jpeg,image/png,image/webp" />
        <div class="cd-cover" data-cover-preview${c.cover ? "" : " hidden"}>${c.cover ? `<img alt="Your centre photo" src="${esc(c.cover)}" /><button type="button" class="link-btn" data-cover-clear>Remove photo</button>` : ""}</div>
        <span class="field__hint">A room or a doorway, not the children. JPEG, PNG or WebP, up to 5 MB. Don't include faces of children.</span>
      </div>
      <p class="error" role="alert" hidden></p>
      <div class="view__actions"><button type="submit" class="btn btn--primary">Save centre details</button></div>
    </form>
    <div class="cd-centre__side">
      <h2 class="cd-section__h">Something wrong?</h2>
      <p>If a volunteer or a session worries you, tell us straight away. We can pause a role or a student's account at once.</p>
      <a class="btn btn--quiet btn--small" href="mailto:hello@studenttutor.example?subject=Report%20a%20concern">Report a concern</a>
    </div>`;
}

$('[data-panel="centre"]').addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.closest(".cd-profile");
  if (!f) return;
  const err = $(".error", f);
  const profile = {
    name: f.name.value.trim(), kind: f.kind.value, area: f.area.value.trim(),
    address: f.address.value.trim(), registration: f.registration.value.trim(),
    contact: f.contact.value.trim(), phone: f.phone.value.trim(),
    description: f.description.value.trim(), serves: f.serves.value.trim(), lookingFor: f.looking.value.trim(),
  };
  if (profile.name.length < 2) { err.textContent = "Add your centre's name."; err.hidden = false; return; }
  const file = f.cover.files?.[0] || null;
  if (file && !/^image\/(jpeg|png|webp)$/.test(file.type)) { err.textContent = "Use a JPEG, PNG or WebP picture."; err.hidden = false; return; }
  if (file && file.size > 5 * 1024 * 1024) { err.textContent = "That picture is over 5 MB. Use a smaller one."; err.hidden = false; return; }
  err.hidden = true;
  try {
    await store.saveProfile(profile);
    if (file) { const url = await store.uploadImage(file); await store.setCover(url); profile.cover = url; }
    else if (f.dataset.coverCleared) { await store.setCover(""); profile.cover = ""; }
  }
  catch (ex) { err.textContent = ex?.message || "We couldn't save that. Try again."; err.hidden = false; return; }
  db.centre = { ...db.centre, ...profile, type: KIND[profile.kind] };
  fillHead();
  toast("Saved. Volunteers see this on your role cards.");
});

$('[data-panel="centre"]').addEventListener("click", (e) => {
  if (!e.target.closest("[data-cover-clear]")) return;
  const f = e.target.closest(".cd-profile");
  f.dataset.coverCleared = "1"; f.cover.value = "";
  const box = $("[data-cover-preview]", f); box.hidden = true; box.innerHTML = "";
});
$('[data-panel="centre"]').addEventListener("change", (e) => {
  if (e.target.name !== "cover") return;
  const f = e.target.closest(".cd-profile"), file = e.target.files?.[0];
  const box = $("[data-cover-preview]", f);
  if (!file) return;
  delete f.dataset.coverCleared;
  box.hidden = false; box.innerHTML = `<img alt="Your centre photo" src="${URL.createObjectURL(file)}" />`;
});

// ---------------------------------------------------------------------
// Post or edit a role
// ---------------------------------------------------------------------
const form = $(".cd-form");
let editing = null, places = 4, photoFile = null, photoUrl = "";
const photoInput = $("#r-photo"), photoBox = $("[data-photo-preview]");

function drawPhoto() {
  photoBox.hidden = !photoUrl;
  photoBox.innerHTML = photoUrl
    ? `<img alt="The photo volunteers will see" src="${photoUrl}" /><button type="button" class="link-btn" data-photo-clear>Remove photo</button>`
    : "";
}

photoInput.addEventListener("change", () => {
  const file = photoInput.files?.[0] || null;
  if (file && !/^image\/(jpeg|png|webp)$/.test(file.type)) { photoInput.value = ""; toast("Use a JPEG, PNG or WebP picture."); return; }
  if (file && file.size > 5 * 1024 * 1024) { photoInput.value = ""; toast("That picture is over 5 MB. Use a smaller one."); return; }
  photoFile = file;
  photoUrl = file ? URL.createObjectURL(file) : photoUrl;
  drawPhoto(); drawPreview();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-photo-clear]")) return;
  photoFile = null; photoUrl = ""; photoInput.value = ""; drawPhoto(); drawPreview();
});

function fillChips(name, all) {
  $(`[data-multi="${name}"]`).innerHTML = all.map((v) => `<button type="button" class="chip" role="checkbox" aria-checked="false" data-value="${esc(v)}">${esc(v)}</button>`).join("");
}
fillChips("subjects", SUBJECTS);
fillChips("levels", LEVELS);
form.day.innerHTML = DAYS.map((d) => `<option>${d}</option>`).join("");
form.start.innerHTML = TIMES.slice(0, -1).map((t) => `<option value="${t}">${clock(t)}</option>`).join("");
form.end.innerHTML = TIMES.slice(1).map((t) => `<option value="${t}">${clock(t)}</option>`).join("");

const picked = (name) => $$(`[data-multi="${name}"] [aria-checked="true"]`).map((c) => c.dataset.value);
const one = (name) => $(`[data-one="${name}"] [aria-checked="true"]`)?.dataset.value;
const setMulti = (name, vals) => $$(`[data-multi="${name}"] .chip`).forEach((c) => c.setAttribute("aria-checked", String(vals.includes(c.dataset.value))));
const setOne = (name, val) => $$(`[data-one="${name}"] .chip`).forEach((c) => c.setAttribute("aria-checked", String(c.dataset.value === String(val))));

function openEditor(role) {
  editing = role || null;
  const r = role || { title: "", what: "", subjects: [], levels: [], day: "Saturdays", start: "10:00", end: "12:00", startsOn: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), where: "centre", room: "", places: 4, minAge: 13 };
  form.title.value = r.title; form.what.value = r.what; form.day.value = r.day; form.start.value = r.start; form.end.value = r.end;
  form.startsOn.value = r.startsOn; form.room.value = r.room;
  photoFile = null; photoUrl = r.image || ""; photoInput.value = ""; drawPhoto();
  setMulti("subjects", r.subjects); setMulti("levels", r.levels); setOne("where", r.where); setOne("minAge", r.minAge);
  places = r.places; $("[data-places]").textContent = places;
  $("[data-edit-title]").textContent = role ? "Edit role" : "Post a role";
  $("[data-save]").textContent = role ? "Save changes" : "Post role";
  $(".error", form).hidden = true;
  show("edit");
  scrollTo(0, 0);
  drawPreview();
  form.title.focus();
}

function drawPreview() {
  const subj = picked("subjects"), lv = picked("levels"), where = one("where");
  const h = hoursOf(form.start.value, form.end.value);
  const title = form.title.value.trim();
  $("[data-preview]").innerHTML = `
    ${photoUrl ? `<img class="ui-role__photo" src="${photoUrl}" alt="" />` : ""}
    <div class="ui-role__top"><span class="ui-role__where">${esc(db.centre.name)}</span><span class="ui-tag ui-tag--open">Open</span></div>
    <h3 class="ui-role__title${title ? "" : " is-empty"}">${esc(title || "Name your role")}</h3>
    ${form.what.value.trim() ? `<p class="ui-role__what">${esc(form.what.value.trim())}</p>` : ""}
    <dl class="ui-role__facts">
      <div><dt>When</dt><dd>${esc(form.day.value)}, ${h > 0 ? span(form.start.value, form.end.value) : "choose a time"}</dd></div>
      <div><dt>Where</dt><dd>${where === "online" ? "Online, hosted by the centre" : "At the centre"}</dd></div>
      <div><dt>VIA hours</dt><dd>${h > 0 ? `${hrs(h)} each session` : "None yet"}</dd></div>
      <div><dt>Places</dt><dd><span class="ui-meter" style="--fill:${editing ? Math.min(1, filled(editing) / places) : 0}" aria-hidden="true"></span> ${editing ? filled(editing) : 0} of ${places} filled</dd></div>
    </dl>
    <div class="ui-role__foot"><span>${esc([subj.join(", "), levelRange(lv), `Age ${one("minAge")} and up`].filter(Boolean).join(" · "))}</span><span class="ui-btn">Apply</span></div>`;
}

form.addEventListener("input", drawPreview);
form.addEventListener("change", drawPreview);
form.addEventListener("click", (e) => {
  const c = e.target.closest(".chip");
  if (c?.closest("[data-multi]")) c.setAttribute("aria-checked", String(c.getAttribute("aria-checked") !== "true"));
  else if (c?.closest("[data-one]")) $$(".chip", c.parentElement).forEach((x) => x.setAttribute("aria-checked", String(x === c)));
  const s = e.target.closest("[data-step]");
  if (s) { places = Math.max(1, Math.min(30, places + Number(s.dataset.step))); $("[data-places]").textContent = places; }
  if (c || s) drawPreview();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $(".error", form);
  const role = {
    title: form.title.value.trim(), what: form.what.value.trim(), subjects: picked("subjects"), levels: picked("levels"),
    day: form.day.value, start: form.start.value, end: form.end.value, startsOn: form.startsOn.value, where: one("where"),
    room: form.room.value.trim(), places, minAge: Number(one("minAge")), status: editing?.status === "closed" ? "closed" : "open",
  };
  const msg = !role.title ? "Give the role a name, so students know what it is."
    : !role.subjects.length ? "Choose at least one subject."
    : !role.levels.length ? "Choose the children's levels."
    : hoursOf(role.start, role.end) <= 0 ? "The end time has to be after the start time."
    : !role.startsOn ? "Choose the date of the first session." : "";
  if (msg) { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
  err.hidden = true;
  if (editing) role.id = editing.id;
  try {
    const id = await store.saveRole(role);
    if (photoFile) {
      const url = await store.uploadImage(photoFile);
      await store.setRoleImage(id || role.id, url);
      if (!DEMO) await store.load();
    }
  }
  catch (ex) {
    err.textContent = ex?.message || "We couldn't save that. Try again.";
    err.hidden = false;
    err.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  photoFile = null; photoUrl = "";
  show("desk"); setTab("roles"); renderAll();
  const live = db.centre.status === "verified";
  toast(editing
    ? (live ? "Saved. Students see the changes now." : "Saved. It shows to volunteers once we've checked your centre.")
    : (live ? `${role.title} is live. Students can apply from today.` : `${role.title} is saved. We'll show it once we've checked your centre.`));
  editing = null;
});

$$("[data-cancel-edit]").forEach((b) => b.addEventListener("click", () => { editing = null; show("desk"); }));
document.addEventListener("click", (e) => { if (e.target.closest("[data-new-role]")) openEditor(null); });

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------
function fillHead() {
  $("[data-centre-name]").textContent = db.centre.name;
  $("[data-centre-type]").textContent = db.centre.type;
  const tag = $("[data-centre-status]");
  const s = db.centre.status || "pending";
  tag.textContent = s === "verified" ? "Approved by Student Tutor" : s === "suspended" ? "Paused by Student Tutor" : s === "declined" ? "Not approved yet" : "Waiting for our answer";
  tag.className = `ui-tag ${s === "verified" ? "ui-tag--done" : "ui-tag--wait"}`;
  const who = $("[data-who]");
  who.textContent = (db.centre.contact || "").split(",")[0];
  who.hidden = !who.textContent;
}

// The access code our team hands a centre: it creates the centre, then the dashboard opens.
$(".claim__form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget, err = $(".error", f);
  const data = {
    serves: f.serves.value.trim(), looking: f.looking.value.trim(),
    code: f.code.value.trim(), name: f.name.value.trim(), kind: f.kind.value,
    contact: f.contact.value.trim(), phone: f.phone.value.trim(),
    address: f.address.value.trim(), area: f.area.value.trim(),
    registration: f.registration.value.trim(), description: f.description.value.trim(),
  };
  if (!data.code) { err.textContent = "Type the access code our team gave you."; err.hidden = false; return; }
  if (data.name.length < 2) { err.textContent = "Add your centre's name."; err.hidden = false; return; }
  err.hidden = true;
  const btn = $("button[type=submit]", f);
  btn.disabled = true; btn.textContent = "Setting up…";
  try {
    await store.claim(data);
    keep("");
    await store.load();
    openDesk();
    toast("Your centre is ready. Post your first role when you like.");
  } catch (ex) {
    err.textContent = ex?.message || "We couldn't use that code. Check it, or ask us for a new one.";
    err.hidden = false;
  } finally {
    btn.disabled = false; btn.textContent = "Set up my centre";
  }
});

function openDesk() {
  fillHead();
  renderAll();
  show("desk");
  const want = location.hash.slice(1);
  setTab(["roles", "apps", "hours", "centre"].includes(want) ? want : "roles");
}

// A link from our team looks like centre.html?code=CTR-ABCD2345. Read the code, then take it out of the
// address bar so it doesn't linger in history or get copied on by accident.
// The code is kept in this browser until it is used, so it survives the email-confirmation step.
const keep = (c) => { try { c ? localStorage.setItem("st_centre_code", c) : localStorage.removeItem("st_centre_code"); } catch { /* private mode */ } };
const kept = () => { try { return localStorage.getItem("st_centre_code") || ""; } catch { return ""; } };
const LINK_CODE = (() => {
  const c = new URLSearchParams(location.search).get("code");
  if (!c) return "";
  history.replaceState(null, "", location.pathname + location.hash);
  return c.trim().slice(0, 16);
})();
const codeForm = $("[data-codecheck]");
function codeAccepted(code) {
  keep(code);
  $("#cl-code").value = code;
  $("#cc-code").value = code;
  $("[data-code-ok]").hidden = false;
  $("[data-code-signup]").hidden = false;
  $("[data-code-go]").hidden = true;
}
codeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $(".error", codeForm), code = $("#cc-code").value.trim();
  err.hidden = true;
  if (!code) { err.textContent = "Type the access code our team gave you."; err.hidden = false; return; }
  try {
    if (await store.checkCode(code)) codeAccepted(code);
    else { err.textContent = "That code isn't valid. Check it, or ask us for a new one."; err.hidden = false; }
  } catch (ex) { err.textContent = DEMO || !store ? "Codes can only be checked on the live site." : "We couldn't check that just now. Try again."; err.hidden = false; }
});
if (LINK_CODE || kept()) {
  const c = LINK_CODE || kept();
  $("#cc-code").value = c; $("#cl-code").value = c;
  if (!DEMO) store?.checkCode?.(c).then((ok) => { if (ok) codeAccepted(c); else keep(""); }).catch(() => {});
}

async function start() {
  if (DEMO) {
    $("[data-demo-note]").hidden = false;
    document.body.classList.add("is-demo");
    if (new URLSearchParams(location.search).has("claim")) { show("claim"); return; }   // a look at the code screen
    await store.load();
    openDesk();
    return;
  }

  if (!supabase) { show("login"); return; }
  initAccount();

  const boot = async (user) => {
    if (!user) { show("login"); return; }
    try { await store.load(); }
    catch (e) { console.error(e); $(".claim__form .error").hidden = true; show("claim"); return; }   // signed in, but not on a centre yet
    openDesk();
  };

  let last;
  const go = (u) => { const id = u?.id || null; if (id === last) return; last = id; boot(u); };
  supabase.auth.getSession().then(({ data }) => go(data.session?.user || null));
  supabase.auth.onAuthStateChange((_e, s) => go(s?.user || null));
}
start();
