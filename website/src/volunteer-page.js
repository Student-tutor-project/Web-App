// The volunteer page. A student keeps a short volunteer profile, starts a VIA group or joins one
// with its code, and applies to community centre roles alone or for the whole group.
// Live: Supabase functions from supabase/migrations/20261128150000_via_groups.sql (my_via,
// save_volunteer_profile, create_via_group, join_via_group, leave_via_group, remove_via_group_member,
// new_via_group_code, open_via_roles, apply_via_role, withdraw_via_application).
// ?demo runs the same page on sample data in memory. Every call goes through `store`.
import "./style.css";
import "./centres.css";
import { supabase } from "./supabase.js";
import { initAccount } from "./account.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fDate = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short" });

const SUBJECTS = ["English", "Maths", "Science", "Chinese", "Malay", "Tamil", "Physics", "Chemistry", "Biology"];
const LEVELS = ["Secondary 1", "Secondary 2", "Secondary 3", "Secondary 4", "Secondary 5", "JC 1", "JC 2", "Polytechnic", "ITE", "University"];
const YEAR = new Date().getFullYear();
const clock = (t) => { const [h, m] = String(t).split(":").map(Number); return `${h % 12 || 12}${m ? `.${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const span = (a, b) => { const [x, y] = [clock(a), clock(b)]; return x.slice(-2) === y.slice(-2) ? `${x.slice(0, -3)} to ${y}` : `${x} to ${y}`; };
const PRIMARY_SEC = ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6", "Secondary 1", "Secondary 2", "Secondary 3", "Secondary 4"];
const levelsLine = (ls) => {
  const l = PRIMARY_SEC.filter((x) => (ls || []).includes(x));
  if (!l.length) return "Any level";
  if (l.length === 1) return l[0];
  const [a, b] = [l[0], l[l.length - 1]];
  return a.split(" ")[0] === b.split(" ")[0] ? `${a} to ${b.split(" ")[1]}` : `${a} to ${b}`;
};
const fmtCode = (c) => String(c || "").replace(/^(...)(...)$/, "$1-$2");
const STATUS = {
  waiting: ["ui-tag--wait", "Waiting for the centre"],
  accepted: ["ui-tag--done", "Accepted"],
  declined: ["ui-tag--wait", "Places taken"],
};

// ---------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------
const DEMO = new URLSearchParams(location.search).has("demo");

function demoStore() {
  const me = "u-me";
  const people = { "u-me": ["Wei Ling", "Secondary 3"], "u-2": ["Arjun", "Secondary 3"], "u-3": ["Hui Min", "Secondary 3"], "u-4": ["Danish", "Secondary 3"] };
  const d = {
    profile: { first_name: "Wei Ling", level: "Secondary 3", birth_year: YEAR - 15, subjects: ["English", "Maths"] },
    groups: [{ id: "g1", name: "3E Service Learning", code: "KTR482", lead_id: me, members: ["u-me", "u-2", "u-3", "u-4"] }],
    roles: [
      { id: "r1", centre: "Kampong Ubi Community Club", area: "Ubi", photo: "", about: "A neighbourhood club in Ubi running homework support for Primary 3 to 6 children. Our staff stay in the room for every session.", title: "Homework club helpers", what: "Sit with Primary 3 to 6 children while they do their school homework. Explain what they're stuck on; don't do it for them.", subjects: ["English", "Maths"], levels: ["Primary 3", "Primary 6"], day: "Wednesdays", start_time: "15:00", end_time: "17:00", starts_on: `${YEAR + 1}-01-14`, mode: "centre", places: 6, filled: 2, min_age: 13 },
      { id: "r2", centre: "Kampong Ubi Community Club", area: "Ubi", title: "Reading buddies", what: "Read picture books and short chapters one to one with Primary 1 and 2 children, then talk about the story.", subjects: ["English"], levels: ["Primary 1", "Primary 2"], day: "Saturdays", start_time: "10:00", end_time: "11:30", starts_on: `${YEAR + 1}-01-10`, mode: "centre", places: 8, filled: 3, min_age: 13 },
      { id: "r3", centre: "Taman Jurong Family Service Centre", area: "Jurong West", title: "PSLE Maths revision, online", what: "Go through past-year PSLE Maths questions with a small group on a video call the centre runs. A staff member is always on the call.", subjects: ["Maths"], levels: ["Primary 6"], day: "Tuesdays", start_time: "19:00", end_time: "20:00", starts_on: `${YEAR + 1}-02-03`, mode: "online", places: 4, filled: 0, min_age: 15 },
    ],
    apps: [
      { id: "a1", role_id: "r2", group_id: "g1", applicant: me, status: "waiting", created_at: new Date(Date.now() - 2 * 864e5).toISOString() },
      { id: "a2", role_id: "r1", group_id: null, applicant: me, status: "accepted", created_at: new Date(Date.now() - 6 * 864e5).toISOString() },
    ],
    hours: [
      { id: "h1", role_id: "r1", role: "Homework club helpers", centre: "Kampong Ubi Community Club", date: new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10), hours: 2, status: "confirmed" },
      { id: "h2", role_id: "r1", role: "Homework club helpers", centre: "Kampong Ubi Community Club", date: new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10), hours: 2, status: "logged" },
    ],
  };
  const rid = () => Math.random().toString(36).slice(2, 8);
  const code = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
  const fail = (m) => { throw new Error(m); };
  const locked = (g) => d.apps.some((a) => a.group_id === g.id && ["waiting", "accepted"].includes(a.status));
  const age = () => YEAR - d.profile.birth_year;
  return {
    async mine() {
      const groups = d.groups.filter((g) => g.members.includes(me)).map((g) => ({
        id: g.id, name: g.name, code: g.code, lead: g.lead_id === me, locked: locked(g),
        members: g.members.map((u) => ({ user_id: u, name: people[u][0], level: people[u][1], lead: u === g.lead_id, me: u === me })),
      }));
      const applications = d.apps.filter((a) => a.status !== "withdrawn").map((a) => {
        const r = d.roles.find((x) => x.id === a.role_id), g = d.groups.find((x) => x.id === a.group_id);
        return { id: a.id, role_id: a.role_id, status: a.status, group: g?.name || null, group_id: a.group_id, mine: a.applicant === me, role: r.title, centre: r.centre, area: r.area,
          day: r.day, start: r.start_time, end: r.end_time, starts_on: r.starts_on, mode: r.mode, created_at: a.created_at,
          room: a.status === "accepted" ? "Level 2, Activity Room B" : null, address: a.status === "accepted" ? "10 Ubi Ave 1" : null };
      });
      return { profile: d.profile, groups, applications };
    },
    async roles() { return d.roles; },
    async saveProfile(p) { d.profile = p; people[me] = [p.first_name, p.level]; },
    async createGroup(name) {
      if (d.groups.filter((g) => g.members.includes(me)).length >= 5) fail("You can be in up to 5 groups");
      const g = { id: rid(), name, code: code(), lead_id: me, members: [me] };
      d.groups.push(g);
      return g.code;
    },
    async joinGroup(c) {
      if (c === "ABC234") {                                   // a sample group to try joining
        if (d.groups.some((g) => g.id === "g-demo")) fail("You are already in this group");
        people["u-5"] = ["Siti", "Secondary 4"];
        d.groups.push({ id: "g-demo", name: "Red Cross Youth, Bedok", code: "ABC234", lead_id: "u-5", members: ["u-5", me] });
        return;
      }
      fail(d.groups.some((g) => g.code === c) ? "You are already in this group" : "No group has that code");
    },
    async leaveGroup(id) {
      const g = d.groups.find((x) => x.id === id);
      g.members = g.members.filter((u) => u !== me);
      if (!g.members.length) d.groups = d.groups.filter((x) => x !== g);
      else if (g.lead_id === me) g.lead_id = g.members[0];
    },
    async removeMember(id, u) { const g = d.groups.find((x) => x.id === id); g.members = g.members.filter((x) => x !== u); },
    async newCode(id) { const g = d.groups.find((x) => x.id === id); g.code = code(); return g.code; },
    async apply(roleId, groupId) {
      const r = d.roles.find((x) => x.id === roleId);
      if (d.apps.some((a) => a.role_id === roleId && a.status !== "withdrawn" && (groupId ? a.group_id === groupId : !a.group_id && a.applicant === me))) fail("You have already applied for this role");
      if (groupId && d.groups.find((g) => g.id === groupId).members.length < 2) fail("A group needs at least 2 people to apply together");
      if (age() < r.min_age) fail(`This role is for volunteers aged ${r.min_age} and up (${d.profile.first_name})`);
      d.apps.unshift({ id: rid(), role_id: roleId, group_id: groupId, applicant: me, status: "waiting", created_at: new Date().toISOString() });
    },
    async withdraw(id) { d.apps.find((a) => a.id === id).status = "withdrawn"; },
    async hours() { return d.hours; },
    async logHours(roleId, date, hrs) {
      const r = d.roles.find((x) => x.id === roleId);
      const same = d.hours.find((h) => h.role_id === roleId && h.date === date);
      if (same) { same.hours = hrs; same.status = "logged"; return; }
      d.hours.unshift({ id: rid(), role_id: roleId, role: r.title, centre: r.centre, date, hours: hrs, status: "logged" });
    },
  };
}

function liveStore() {
  const call = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  return {
    mine: () => call("my_via"),
    roles: () => call("open_via_roles"),
    saveProfile: (p) => call("save_volunteer_profile", { p_first_name: p.first_name, p_level: p.level, p_birth_year: p.birth_year, p_subjects: p.subjects }),
    createGroup: async (name) => (await call("create_via_group", { p_name: name }))?.[0]?.join_code,
    joinGroup: (c) => call("join_via_group", { p_code: c }),
    leaveGroup: (id) => call("leave_via_group", { p_group: id }),
    removeMember: (id, u) => call("remove_via_group_member", { p_group: id, p_user: u }),
    newCode: (id) => call("new_via_group_code", { p_group: id }),
    apply: (roleId, groupId) => call("apply_via_role", { p_role: roleId, p_group: groupId || null, p_note: "" }),
    withdraw: (id) => call("withdraw_via_application", { p_app: id }),
    hours: () => call("my_via_hours"),
    logHours: (roleId, date, hrs) => call("log_via_hours", { p_role: roleId, p_date: date, p_hours: hrs }),
  };
}

// Our own raise messages (code P0001) are written for students; anything else gets a plain fallback.
const explain = (e) => {
  if (e?.code === "P0001" || (DEMO && e?.message)) return e.message.replace(/([^.?!])$/, "$1.");
  if (/fetch|network/i.test(e?.message || "")) return "We couldn't reach the server. Check your connection and try again.";
  if (/could not find the function|does not exist/i.test(e?.message || "")) return "Volunteering isn't switched on for this copy of the site yet.";
  console.error(e);
  return "Something went wrong on our side. Try again in a minute, or use Report a problem at the bottom of the page.";
};

// ---------------------------------------------------------------------
// State and rendering
// ---------------------------------------------------------------------
const store = DEMO ? demoStore() : supabase ? liveStore() : null;
let mine = { profile: null, groups: [], applications: [] }, roles = [], hours = [], applying = null, editing = false;
const num = (n) => String(Math.round(Number(n) * 10) / 10);
const HOUR_STATUS = {
  logged: ["ui-tag--wait", "Waiting for the centre"],
  confirmed: ["ui-tag--done", "Confirmed"],
  rejected: ["ui-tag--wait", "Not confirmed"],
};

let toastTimer;
function toast(msg) {
  const t = $(".vol__toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
const fail = (form, e) => { const el = $(".error", form); el.textContent = typeof e === "string" ? e : explain(e); el.hidden = false; };

async function refresh() {
  [mine, roles, hours] = await Promise.all([store.mine(), store.roles(), store.hours()]);
  mine.groups ||= [];
  mine.applications ||= [];
  hours ||= [];
  render();
}

function render() {
  renderProfile();
  renderGroups();
  renderRoles();
  renderApps();
  renderHours();
  // no profile yet: the rest of the page waits for it
  const ready = !!mine.profile;
  $$('[data-sec="groups"], [data-sec="roles"], .vol .lessons').forEach((s) => s.classList.toggle("is-waiting", !ready));
}

function fillProfileForm() {
  const f = $(".vol__profile"), p = mine.profile || {};
  f.first.value = p.first_name || "";
  f.level.innerHTML = `<option value="">Choose your level</option>` + LEVELS.map((l) => `<option${l === p.level ? " selected" : ""}>${l}</option>`).join("");
  const years = Array.from({ length: 14 }, (_, i) => YEAR - 13 - i);
  f.born.innerHTML = `<option value="">Choose a year</option>` + years.map((y) => `<option${y === p.birth_year ? " selected" : ""}>${y}</option>`).join("");
  $("[data-subjects]").innerHTML = SUBJECTS.map((s) => `<button type="button" class="chip" role="checkbox" aria-checked="${(p.subjects || []).includes(s)}" data-subject="${s}">${s}</button>`).join("");
  $(".error", f).hidden = true;
}

function renderProfile() {
  const p = mine.profile, open = !p || editing;
  $(".vol__profile").hidden = !open;
  $(".vol__summary").hidden = open;
  $("[data-cancel-profile]").hidden = !p;
  if (open) return;
  const minor = YEAR - p.birth_year < 18;
  $(".vol__summary-line").innerHTML = `<strong>${esc(p.first_name)}</strong>, ${esc(p.level)}. Helps with ${esc((p.subjects || []).join(", ") || "any subject")}.${minor ? ' <span class="vol__muted">Centres see that you\'re under 18.</span>' : ""}`;
}

function renderGroups() {
  const box = $("[data-groups]");
  if (!mine.groups.length) {
    box.innerHTML = `<p class="vol__empty">You're not in a group yet. Start one below, or ask your group's lead for their code.</p>`;
    return;
  }
  box.innerHTML = mine.groups.map((g) => `
    <article class="vol__group" data-group="${g.id}">
      <div class="vol__group-top">
        <div>
          <h3>${esc(g.name)}</h3>
          <p class="vol__muted">${plural(g.members.length, "person", "people")}${g.lead ? ". You started this group" : ""}</p>
        </div>
        <div class="vol__code">
          <span class="vol__code-label">Group code</span>
          <span class="vol__code-value">${fmtCode(g.code)}</span>
          <button type="button" class="link-btn" data-copy="${fmtCode(g.code)}">Copy code</button>
        </div>
      </div>
      ${g.locked ? `<p class="vol__lock">This group has applied for a role, so nobody new can join until the centre decides or the application is withdrawn.</p>` : ""}
      <ul class="vol__members">
        ${g.members.map((m) => `<li>
          <span class="vol__member-name">${esc(m.name)}${m.me ? " (you)" : ""}</span>
          <span class="vol__muted">${esc(m.level)}</span>
          ${m.lead ? `<span class="ui-tag ui-tag--open">Lead</span>` : g.lead && !g.locked ? `<button type="button" class="link-btn" data-remove="${m.user_id}">Remove</button>` : "<span></span>"}
        </li>`).join("")}
      </ul>
      <div class="vol__group-actions">
        ${g.lead ? `<button type="button" class="btn btn--quiet btn--small" data-new-code>Make a new code</button>` : ""}
        <button type="button" class="btn btn--quiet btn--small" data-leave>Leave group</button>
      </div>
    </article>`).join("");
}

const appliedFor = (roleId) => mine.applications.filter((a) => a.role_id === roleId && ["waiting", "accepted"].includes(a.status));

function renderRoles() {
  const box = $("[data-roles]");
  if (!roles.length) {
    box.innerHTML = `<p class="vol__empty">No centre has an open role right now. New roles appear here as soon as a centre posts them.</p>`;
    return;
  }
  const leads = mine.groups.filter((g) => g.lead);
  box.innerHTML = roles.map((r) => {
    const left = Math.max(0, r.places - (r.filled || 0));
    const taken = appliedFor(r.id);
    const isOpen = applying === r.id;
    return `
    <article class="ui-role vol__role" data-role-id="${r.id}">
      ${r.photo || r.centre_cover ? `<img class="ui-role__photo" src="${esc(r.photo || r.centre_cover)}" alt="" loading="lazy" />` : ""}
      <div class="ui-role__top"><span class="ui-role__where">${esc(r.centre)}${r.area ? `, ${esc(r.area)}` : ""}</span>
        <span class="ui-tag ${left ? "ui-tag--open" : "ui-tag--wait"}">${left ? `${plural(left, "place")} left` : "Full"}</span></div>
      <h3 class="ui-role__title">${esc(r.title)}</h3>
      <p class="ui-role__what">${esc(r.what)}</p>
      ${r.serves ? `<p class="vol__serves">${esc(r.serves)}</p>` : ""}
      ${r.about ? `<p class="vol__muted vol__role-bio">${esc(r.about)}</p>` : ""}
      ${r.looking_for ? `<p class="vol__muted vol__role-bio"><strong>Looking for:</strong> ${esc(r.looking_for)}</p>` : ""}
      <dl class="ui-role__facts">
        <div><dt>When</dt><dd>${esc(r.day)}, ${span(r.start_time, r.end_time)}</dd></div>
        <div><dt>Starts</dt><dd>${fDate.format(new Date(r.starts_on))}</dd></div>
        <div><dt>Where</dt><dd>${r.mode === "online" ? "Online, on the centre's call" : "At the centre"}</dd></div>
        <div><dt>Children</dt><dd>${esc(levelsLine(r.levels))}</dd></div>
        <div><dt>Subjects</dt><dd>${esc((r.subjects || []).join(", "))}</dd></div>
      </dl>
      <div class="ui-role__foot">
        <span>For volunteers aged ${r.min_age} and up</span>
        ${taken.length ? `<span class="vol__muted">You've applied${taken[0].group ? ` with ${esc(taken[0].group)}` : ""}</span>`
          : left && !isOpen ? `<button type="button" class="btn btn--primary btn--small" data-apply="${r.id}">Apply</button>` : ""}
      </div>
      ${isOpen ? `
      <form class="vol__apply" novalidate>
        <div class="field">
          <span class="field__label" id="ap-${r.id}">Who's applying?</span>
          <div class="chips" role="radiogroup" aria-labelledby="ap-${r.id}">
            <button type="button" class="chip" role="radio" aria-checked="true" data-who="">Just me</button>
            ${leads.map((g) => `<button type="button" class="chip" role="radio" aria-checked="false" data-who="${g.id}">${esc(g.name)} (${g.members.length})</button>`).join("")}
          </div>
          <span class="field__hint">${leads.length ? "For a group, the centre gets one application with everyone's first name and level, and accepts or declines you all together." : "To apply as a group, start one above. Only the person who started a group can apply for it."}</span>
        </div>
        <p class="error" role="alert" hidden></p>
        <div class="view__actions">
          <button type="submit" class="btn btn--primary btn--small">Send application</button>
          <button type="button" class="btn btn--quiet btn--small" data-cancel-apply>Cancel</button>
        </div>
      </form>` : ""}
    </article>`;
  }).join("");
}

function renderApps() {
  const list = $("[data-apps]");
  if (!mine.applications.length) {
    list.innerHTML = `<li class="lessons__empty">Nothing yet. Apply for a role above and it shows here.</li>`;
    return;
  }
  list.innerHTML = mine.applications.map((a) => {
    const [cls, label] = STATUS[a.status] || STATUS.waiting;
    const where = a.status === "accepted"
      ? (a.mode === "online" ? "Online. The centre sends the call link in your group chat." : `${esc(a.room || "")}${a.room && a.address ? ", " : ""}${esc(a.address || "")}`)
      : a.status === "declined" ? "The centre filled its places. Try another role." : "";
    return `<li class="vol__app">
      <div class="vol__app-main">
        <span class="vol__app-title">${esc(a.role)}</span>
        <span class="vol__muted">${esc(a.centre)}. ${esc(a.day)}, ${span(a.start, a.end)}. ${a.group ? `As ${esc(a.group)}` : "Just you"}</span>
        ${where ? `<span class="vol__app-where">${where}</span>` : ""}
      </div>
      <span class="ui-tag ${cls}">${label}</span>
      ${a.mine && ["waiting", "accepted"].includes(a.status) ? `<button type="button" class="link-btn" data-withdraw="${a.id}">Withdraw</button>` : "<span></span>"}
    </li>`;
  }).join("");
}

function renderHours() {
  const accepted = mine.applications.filter((a) => a.status === "accepted");
  const form = $(".vol__log");
  const keep = form.role.value;
  form.role.innerHTML = accepted.length
    ? accepted.map((a) => `<option value="${a.role_id}">${esc(a.role)} — ${esc(a.centre)}</option>`).join("")
    : `<option value="">No accepted roles yet</option>`;
  if (keep && accepted.some((a) => a.role_id === keep)) form.role.value = keep;
  form.querySelector("button[type=submit]").disabled = !accepted.length;

  const list = $("[data-hours]");
  if (!hours.length) {
    list.innerHTML = `<li class="lessons__empty">Nothing logged yet. Once a centre accepts you, log each session here and it counts towards VIA.</li>`;
    return;
  }
  const total = (status) => hours.filter((h) => h.status === status).reduce((n, h) => n + Number(h.hours), 0);
  list.innerHTML = `<li class="lessons__empty">${num(total("confirmed"))} hours confirmed${total("logged") ? `, ${num(total("logged"))} waiting for the centre` : ""}.</li>`
    + hours.map((h) => {
      const [cls, label] = HOUR_STATUS[h.status] || HOUR_STATUS.logged;
      return `<li class="vol__app">
        <div class="vol__app-main">
          <span class="vol__app-title">${esc(h.role)}</span>
          <span class="vol__muted">${esc(h.centre)} · ${fDate.format(new Date(h.date))}</span>
        </div>
        <span class="vol__muted">${num(h.hours)} ${Number(h.hours) === 1 ? "hour" : "hours"}</span>
        <span class="ui-tag ${cls}">${label}</span>
      </li>`;
    }).join("");
}

// ---------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------
async function act(fn, done, form) {
  try { await fn(); await refresh(); if (done) toast(done); }
  catch (e) { form ? fail(form, e) : toast(explain(e)); }
}

$(".vol__profile").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const p = {
    first_name: f.first.value.trim(),
    level: f.level.value,
    birth_year: Number(f.born.value),
    subjects: $$("[data-subject][aria-checked=true]").map((c) => c.dataset.subject),
  };
  if (!p.first_name) return fail(f, "Add your first name.");
  if (!p.level) return fail(f, "Choose your level.");
  if (!p.birth_year) return fail(f, "Choose the year you were born.");
  if (!p.subjects.length) return fail(f, "Choose at least one subject.");
  const first = !mine.profile;
  editing = false;
  act(() => store.saveProfile(p), first ? "Saved. Now start a group, join one with a code, or apply on your own." : "Saved.", f);
});
$("[data-subjects]").addEventListener("click", (e) => {
  const c = e.target.closest("[data-subject]");
  if (c) c.setAttribute("aria-checked", String(c.getAttribute("aria-checked") !== "true"));
});
$("[data-edit-profile]").addEventListener("click", () => { editing = true; fillProfileForm(); renderProfile(); $("#v-first").focus(); });
$("[data-cancel-profile]").addEventListener("click", () => { editing = false; renderProfile(); });

$('[data-form="create"]').addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget, name = f.name.value.trim();
  $(".error", f).hidden = true;
  if (!mine.profile) return fail(f, "Save the About you section first.");
  if (name.length < 2) return fail(f, "Give your group a name, like your class or CCA.");
  let code;
  await act(async () => { code = await store.createGroup(name); f.reset(); }, null, f);
  if (code) toast(`Group started. Share the code ${fmtCode(code)} with the others so they can join from their own accounts.`);
});

const codeInput = $("#v-code");
codeInput.addEventListener("input", () => {
  const raw = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  codeInput.value = raw.length > 3 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw;
});
$('[data-form="join"]').addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.currentTarget, c = f.code.value.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  $(".error", f).hidden = true;
  if (!mine.profile) return fail(f, "Save the About you section first.");
  if (c.length !== 6) return fail(f, "Group codes have 6 letters and numbers, like ABC-234.");
  act(async () => { await store.joinGroup(c); f.reset(); }, "You've joined the group. The lead can now apply for all of you.", f);
});

$("[data-groups]").addEventListener("click", (e) => {
  const card = e.target.closest("[data-group]");
  if (!card) return;
  const g = mine.groups.find((x) => x.id === card.dataset.group);
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.copy) {
    navigator.clipboard?.writeText(b.dataset.copy).then(() => toast(`Copied ${b.dataset.copy}.`), () => toast(`The code is ${b.dataset.copy}.`));
  } else if (b.hasAttribute("data-new-code")) {
    act(() => store.newCode(g.id), "New code made. The old code no longer works; people already in the group stay in it.");
  } else if (b.dataset.remove) {
    const m = g.members.find((x) => x.user_id === b.dataset.remove);
    if (b.dataset.sure) return act(() => store.removeMember(g.id, m.user_id), `${m.name} is no longer in ${g.name}.`);
    b.dataset.sure = "1"; b.textContent = `Remove ${m.name}?`;
  } else if (b.hasAttribute("data-leave")) {
    if (b.dataset.sure) return act(() => store.leaveGroup(g.id), g.members.length === 1 ? `${g.name} is closed.` : `You've left ${g.name}.${g.lead ? " The person who joined first after you is now the lead." : ""}`);
    b.dataset.sure = "1";
    b.textContent = g.locked ? "Leave? You'll come off its application" : "Tap again to leave";
  }
});

$("[data-roles]").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.apply) {
    if (!mine.profile) { toast("Save the About you section first."); $("#v-first").focus(); return; }
    applying = b.dataset.apply; renderRoles();
    $(".vol__apply [role=radio]")?.focus();
  } else if (b.hasAttribute("data-cancel-apply")) { applying = null; renderRoles(); }
  else if (b.hasAttribute("data-who")) {
    $$("[data-who]", b.parentElement).forEach((c) => c.setAttribute("aria-checked", String(c === b)));
  }
});
$("[data-roles]").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, who = $("[data-who][aria-checked=true]", f)?.dataset.who || null;
  const role = roles.find((r) => r.id === applying), g = mine.groups.find((x) => x.id === who);
  const roleId = applying;
  act(async () => { await store.apply(roleId, who); applying = null; },
    g ? `Sent. ${role.centre} sees one application for ${g.name} and decides for all ${g.members.length} of you together.` : `Sent. ${role.centre} will reply here.`, f);
});

$("[data-apps]").addEventListener("click", (e) => {
  const b = e.target.closest("[data-withdraw]");
  if (!b) return;
  if (b.dataset.sure) return act(() => store.withdraw(b.dataset.withdraw), "Withdrawn. If it was a group application, the group can take new members again.");
  b.dataset.sure = "1"; b.textContent = "Tap again to withdraw";
});

$(".vol__log").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const roleId = f.role.value, date = f.date.value, hrs = Number(f.hours.value);
  if (!roleId) return fail(f, "A centre has to accept you for a role first.");
  if (!date) return fail(f, "Choose the date of the session.");
  if (!(hrs > 0 && hrs <= 12)) return fail(f, "Enter the hours you volunteered, up to 12.");
  act(async () => { await store.logHours(roleId, date, hrs); f.hours.value = ""; },
    "Logged. The centre confirms it, then it counts towards your VIA hours.", f);
});

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------
initAccount();

// Anyone can read the open roles (open_via_roles is open to the public); applying needs an account.
function publicCard(r) {
  const left = Math.max(0, r.places - (r.filled || 0));
  return `
    <article class="ui-role vol__role">
      ${r.photo || r.centre_cover ? `<img class="ui-role__photo" src="${esc(r.photo || r.centre_cover)}" alt="" loading="lazy" />` : ""}
      <div class="ui-role__top"><span class="ui-role__where">${esc(r.centre)}${r.area ? `, ${esc(r.area)}` : ""}</span>
        <span class="ui-tag ${left ? "ui-tag--open" : "ui-tag--wait"}">${left ? `${plural(left, "place")} left` : "Full"}</span></div>
      <h3 class="ui-role__title">${esc(r.title)}</h3>
      <p class="ui-role__what">${esc(r.what)}</p>
      ${r.serves ? `<p class="vol__serves">${esc(r.serves)}</p>` : ""}
      ${r.looking_for ? `<p class="vol__muted vol__role-bio"><strong>Looking for:</strong> ${esc(r.looking_for)}</p>` : ""}
      <dl class="ui-role__facts">
        <div><dt>When</dt><dd>${esc(r.day)}, ${span(r.start_time, r.end_time)}</dd></div>
        <div><dt>Starts</dt><dd>${fDate.format(new Date(r.starts_on))}</dd></div>
        <div><dt>Where</dt><dd>${r.mode === "online" ? "Online, on the centre's call" : "At the centre"}</dd></div>
        <div><dt>Children</dt><dd>${esc(levelsLine(r.levels))}</dd></div>
        <div><dt>Subjects</dt><dd>${esc((r.subjects || []).join(", "))}</dd></div>
      </dl>
      <div class="ui-role__foot"><span>For volunteers aged ${r.min_age} and up</span></div>
    </article>`;
}

async function showPublicRoles() {
  if (!store) return;
  try {
    const list = await store.roles();
    if (!list?.length) return;
    $("[data-public-roles]").innerHTML = list.map(publicCard).join("");
    $("[data-public]").hidden = false;
  } catch (e) { /* roles not switched on yet: the gate above still works */ }
}

async function route(user) {
  if (!user && !DEMO) { show("out"); showPublicRoles(); return; }
  show("me");
  try { await refresh(); }
  catch (e) { toast(explain(e)); }
  if (!mine.profile) fillProfileForm();
}

if (DEMO) {
  $("[data-demo-note]").hidden = false;
  route(true).then(fillProfileForm);
} else if (!supabase) {
  show("out");
  $('[data-view="out"] p').textContent = "Accounts aren't set up on this copy of the site yet, so volunteering is switched off.";
} else {
  let last;
  const go = (u) => { const id = u?.id || null; if (id !== last) { last = id; route(u); } };
  supabase.auth.getSession().then(({ data }) => go(data.session?.user || null));
  supabase.auth.onAuthStateChange((_e, s) => go(s?.user || null));
}
