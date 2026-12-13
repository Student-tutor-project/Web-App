// Student volunteer profile: first name, level, birth year and subjects.
// Live: my_via() and save_volunteer_profile() (via_groups).
// ?demo runs the same page on sample data in memory.
import { pendingJoin } from "./chat/pending-join.js";
import "./style.css";
import "./centres.css";
import "./profile.css";
import { supabase } from "./supabase.js";
import { initAccount } from "./account.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });

const SUBJECTS = ["English", "Maths", "Science", "Chinese", "Malay", "Tamil", "Physics", "Chemistry", "Biology"];
const LEVELS = ["Secondary 1", "Secondary 2", "Secondary 3", "Secondary 4", "Secondary 5", "JC 1", "JC 2", "Polytechnic", "ITE", "University"];
const YEAR = new Date().getFullYear();
const DEMO = new URLSearchParams(location.search).has("demo");

initAccount();

const volForm = $('[data-form="volunteer"]');
let user = null, busy = false;

// ---------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------
function demoStore() {
  let vol = null;
  return {
    user: { id: "demo", user_metadata: { role: "tutor", full_name: "Wei Ling Tan" } },
    async volunteer() { return vol; },
    async saveVolunteer(v) { vol = v; },
  };
}

function liveStore() {
  const call = async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  return {
    async volunteer() { return (await call("my_via"))?.profile || null; },
    async saveVolunteer(v) {
      await call("save_volunteer_profile", { p_first_name: v.first_name, p_level: v.level, p_birth_year: v.birth_year, p_subjects: v.subjects });
    },
  };
}

const store = DEMO ? demoStore() : supabase ? liveStore() : null;

// Our own messages (code P0001) are written for students; anything else gets a plain fallback.
const explain = (e) => {
  if (e?.code === "P0001") return e.message.replace(/([^.?!])$/, "$1.");
  if (/row-level security|violates/i.test(e?.message || "")) return "That wasn't allowed. Log out and back in, then try again.";
  return "We couldn't save that. Check your connection and try again.";
};
const fail = (form, msg) => { const el = $(".error", form); el.textContent = msg; el.hidden = false; $(".saved", form).hidden = true; };
const done = (form, msg) => { const el = $(".saved", form); el.textContent = msg; el.hidden = false; $(".error", form).hidden = true; };

// ---------------------------------------------------------------------
// Volunteering section
// ---------------------------------------------------------------------
function fillVolunteer(p) {
  const f = volForm; p = p || {};
  f.first.value = p.first_name || (user.user_metadata?.full_name || "").split(" ")[0] || "";
  f.level.innerHTML = `<option value="">Choose your level</option>` + LEVELS.map((l) => `<option${l === p.level ? " selected" : ""}>${l}</option>`).join("");
  const years = Array.from({ length: 14 }, (_, i) => YEAR - 13 - i);
  f.born.innerHTML = `<option value="">Choose a year</option>` + years.map((y) => `<option${y === p.birth_year ? " selected" : ""}>${y}</option>`).join("");
  $("[data-subjects]").innerHTML = SUBJECTS.map((s) => `<button type="button" class="chip" role="checkbox" aria-checked="${(p.subjects || []).includes(s)}" data-subject="${s}">${s}</button>`).join("");
}
$("[data-subjects]").addEventListener("click", (e) => {
  const c = e.target.closest("[data-subject]");
  if (c) c.setAttribute("aria-checked", String(c.getAttribute("aria-checked") !== "true"));
});
volForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const f = volForm;
  const v = { first_name: f.first.value.trim(), level: f.level.value, birth_year: Number(f.born.value), subjects: $$("[data-subject][aria-checked=true]", f).map((c) => c.dataset.subject) };
  if (!v.first_name) return fail(f, "Add your first name.");
  if (!v.level) return fail(f, "Choose your level.");
  if (!v.birth_year) return fail(f, "Choose the year you were born.");
  if (!v.subjects.length) return fail(f, "Choose at least one subject.");
  busy = true;
  try {
    await store.saveVolunteer(v);
    if (!DEMO && pendingJoin()) { location.href = "./messages.html"; return; }   // invited to a group chat: join it now
    done(f, "Saved. You can now apply for roles on the volunteer page.");
  }
  catch (ex) { fail(f, explain(ex)); }
  busy = false;
});

// ---------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------
async function route(u) {
  user = u;
  if (!u) return show("out");
  show("me");
  $("[data-lead]").textContent = "Add your volunteering details so centres know who is applying.";
  try { fillVolunteer(await store.volunteer().catch(() => null)); }
  catch (e) { fillVolunteer(null); }
  if (location.hash === "#volunteering") $("#volunteering").scrollIntoView();
}

if (DEMO) {
  $("[data-demo-note]").hidden = false;
  route(store.user);
} else if (!supabase) {
  show("out");
  $('[data-view="out"] p').textContent = "Accounts aren't set up on this copy of the site yet.";
} else {
  let last;
  const go = (u) => { const id = u?.id || null; if (id !== last) { last = id; route(u); } };
  supabase.auth.getSession().then(({ data }) => go(data.session?.user || null));
  supabase.auth.onAuthStateChange((_e, s) => go(s?.user || null));
}
