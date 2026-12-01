// Student tutor profile: photos, what you teach, and (optionally) your volunteering details.
// Live: tutor_profiles and tutor_private (booking tables), my_tutor_profile(), my_via() and
// save_volunteer_profile() (via_groups), photos from supabase/migrations/20261201180000_tutor_profile.sql.
// ?demo runs the same page on sample data in memory.
import "./style.css";
import "./centres.css";
import "./profile.css";
import { supabase } from "./supabase.js";
import { initAccount } from "./account.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });

const MEET_LINK = /^https:\/\/(meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?\S*)?|([a-z0-9-]+\.)?zoom\.us\/(j|my)\/\S+)$/i;
const LINK_HELP = "Paste a Google Meet or Zoom link, like https://meet.google.com/abc-defg-hij or https://zoom.us/j/1234567890.";
const SUBJECTS = ["English", "Maths", "Science", "Chinese", "Malay", "Tamil", "Physics", "Chemistry", "Biology"];
const LEVELS = ["Secondary 1", "Secondary 2", "Secondary 3", "Secondary 4", "Secondary 5", "JC 1", "JC 2", "Polytechnic", "ITE", "University"];
const YEAR = new Date().getFullYear();
const MAX_PHOTOS = 4, MAX_BYTES = 5 * 1024 * 1024, TYPES = /^image\/(jpeg|png|webp)$/;
const DEMO = new URLSearchParams(location.search).has("demo");

initAccount();

const tutorForm = $('[data-form="tutor"]'), volForm = $('[data-form="volunteer"]');
let user = null, isTutor = false, profile = null, photos = [], busy = false;

// ---------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------
function demoStore() {
  let p = { full_name: "Wei Ling Tan", school: "JC2", subjects: ["Maths"], stages: ["Secondary"], rate: 25, about: "A1 in H2 Maths. I like working through one hard question at a time.", photos: [], photo_public: false, under_18: false, status: "draft" };
  let link = "", vol = null;
  return {
    user: { id: "demo", user_metadata: { role: "tutor", full_name: "Wei Ling Tan" } },
    async tutor() { return { profile: p, link }; },
    async volunteer() { return vol; },
    async upload(file) { return URL.createObjectURL(file); },
    async remove() {},
    async saveTutor(row, l) { p = { ...p, ...row }; link = l; return p; },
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
    async tutor() {
      const [p, l] = await Promise.all([call("my_tutor_profile"), supabase.from("tutor_private").select("meeting_link").eq("id", user.id).maybeSingle()]);
      return { profile: p?.[0] || null, link: l.data?.meeting_link || "" };
    },
    async volunteer() { return (await call("my_via"))?.profile || null; },
    async upload(file) {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("profile-photos").upload(path, file, { cacheControl: "31536000", contentType: file.type });
      if (error) throw error;
      return supabase.storage.from("profile-photos").getPublicUrl(path).data.publicUrl;
    },
    async remove(url) {
      const path = String(url).split("/profile-photos/")[1];
      if (path) await supabase.storage.from("profile-photos").remove([decodeURIComponent(path)]);
    },
    async saveTutor(row, link) {
      const a = profile
        ? await supabase.from("tutor_profiles").update(row).eq("id", user.id)
        : await supabase.from("tutor_profiles").insert({ id: user.id, ...row });
      if (a.error) throw a.error;
      const b = await supabase.from("tutor_private").upsert({ id: user.id, meeting_link: link });
      if (b.error) throw b.error;
      return (await call("my_tutor_profile"))?.[0] || null;
    },
    async saveVolunteer(v) {
      await call("save_volunteer_profile", { p_first_name: v.first_name, p_level: v.level, p_birth_year: v.birth_year, p_subjects: v.subjects });
    },
  };
}

const store = DEMO ? demoStore() : supabase ? liveStore() : null;

// Our own messages (code P0001) are written for students; anything else gets a plain fallback.
const explain = (e) => {
  if (e?.code === "P0001") return e.message.replace(/([^.?!])$/, "$1.");
  if (/photos|photo_public|profile-photos|bucket/i.test(e?.message || "")) return "Photos aren't switched on yet. Ask the Student Tutor team to finish the setup.";
  if (/row-level security|violates/i.test(e?.message || "")) return "That wasn't allowed. Log out and back in, then try again.";
  return "We couldn't save that. Check your connection and try again.";
};
const fail = (form, msg) => { const el = $(".error", form); el.textContent = msg; el.hidden = false; $(".saved", form).hidden = true; };
const done = (form, msg) => { const el = $(".saved", form); el.textContent = msg; el.hidden = false; $(".error", form).hidden = true; };

// ---------------------------------------------------------------------
// Tutor section
// ---------------------------------------------------------------------
const picked = (key) => $$(`[data-multi="${key}"] .chip[aria-checked="true"]`, tutorForm).map((c) => c.dataset.value);

function renderPhotos() {
  const list = $("[data-photos]");
  list.innerHTML = photos.map((u, i) => `
    <li class="prof__photo">
      <img src="${esc(u)}" alt="Your photo ${i + 1}" />
      ${i === 0 ? `<span class="prof__main">Main</span>` : `<button type="button" class="prof__mk" data-main="${i}">Make main</button>`}
      <button type="button" class="prof__rm" data-rm="${i}" aria-label="Remove photo ${i + 1}">Remove</button>
    </li>`).join("");
  $("[data-add-photo]").hidden = photos.length >= MAX_PHOTOS;
}

function fillTutor() {
  const p = profile || {};
  tutorForm.full_name.value = p.full_name || user.user_metadata?.full_name || "";
  tutorForm.school.value = p.school || "";
  tutorForm.rate.value = p.rate ?? 25;
  tutorForm.about.value = p.about || "";
  tutorForm.meeting_link.value = tutorForm.dataset.link || "";
  tutorForm.photo_public.checked = !!p.photo_public;
  for (const [key, vals] of [["subjects", p.subjects || []], ["stages", p.stages || []]]) {
    $$(`[data-multi="${key}"] .chip`, tutorForm).forEach((c) => c.setAttribute("aria-checked", String(vals.includes(c.dataset.value))));
  }
  photos = [...(p.photos || [])];
  $("[data-minor-note]").hidden = !p.under_18;
  renderPhotos();
}

async function addPhotos(files) {
  const room = MAX_PHOTOS - photos.length;
  if (!files.length) return;
  if (files.length > room) return fail(tutorForm, `You can add ${room} more ${room === 1 ? "photo" : "photos"}. Remove one first to add another.`);
  for (const f of files) {
    if (!TYPES.test(f.type)) return fail(tutorForm, "Use a JPEG, PNG or WebP picture.");
    if (f.size > MAX_BYTES) return fail(tutorForm, "That picture is over 5 MB. Use a smaller one.");
  }
  $(".error", tutorForm).hidden = true;
  const label = $("[data-add-photo]"); label.classList.add("is-busy");
  try { for (const f of files) photos.push(await store.upload(f)); done(tutorForm, "Photo added. Save your profile to keep it."); }
  catch (e) { fail(tutorForm, explain(e)); }
  label.classList.remove("is-busy");
  renderPhotos();
}

$("[data-add-photo] input").addEventListener("change", (e) => { addPhotos([...e.target.files]); e.target.value = ""; });
$("[data-photos]").addEventListener("click", (e) => {
  const rm = e.target.closest("[data-rm]"), mk = e.target.closest("[data-main]");
  if (rm) { const [u] = photos.splice(Number(rm.dataset.rm), 1); store.remove(u).catch(() => {}); done(tutorForm, "Photo removed. Save your profile to keep that."); }
  if (mk) { const [u] = photos.splice(Number(mk.dataset.main), 1); photos.unshift(u); done(tutorForm, "Main photo changed. Save your profile to keep it."); }
  if (rm || mk) renderPhotos();
});
$$("[data-multi] .chip", tutorForm).forEach((c) => c.addEventListener("click", () => {
  c.setAttribute("aria-checked", String(c.getAttribute("aria-checked") !== "true"));
  $(".error", tutorForm).hidden = true; $(".saved", tutorForm).hidden = true;
}));

tutorForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const f = tutorForm;
  const row = {
    full_name: f.full_name.value.trim(), school: f.school.value.trim(), about: f.about.value.trim(),
    subjects: picked("subjects"), stages: picked("stages"), rate: Number(f.rate.value),
    photos, photo_public: f.photo_public.checked, updated_at: new Date().toISOString(),
  };
  const link = f.meeting_link.value.trim();
  let msg = "";
  if (!row.full_name) msg = "Add the name parents will see.";
  else if (!row.subjects.length) msg = "Choose at least one subject you teach.";
  else if (!row.stages.length) msg = "Choose Primary, Secondary, or both.";
  else if (!(row.rate >= 10 && row.rate <= 200)) msg = "Set a rate between S$10 and S$200 an hour.";
  else if (link && !MEET_LINK.test(link)) msg = LINK_HELP;
  if (msg) return fail(f, msg);
  busy = true;
  const btn = $('[type="submit"]', f), label = btn.textContent;
  btn.disabled = true; btn.textContent = "Saving…";
  try {
    const first = !profile;
    profile = await store.saveTutor(row, link);
    f.dataset.link = link;
    photos = [...(profile?.photos || photos)];
    renderPhotos();
    $("[data-minor-note]").hidden = !profile?.under_18;
    done(f, !link ? "Profile saved. Add your video call link too, so parents can join your lessons."
      : first ? "Profile saved. Now set the hours you can teach." : "Profile saved.");
    $("[data-next]").hidden = false;
  } catch (ex) { fail(f, explain(ex)); }
  btn.disabled = false; btn.textContent = label; busy = false;
});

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
  try { await store.saveVolunteer(v); done(f, "Saved. You can now apply for roles on the volunteer page."); }
  catch (ex) { fail(f, explain(ex)); }
  busy = false;
});

// ---------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------
async function route(u) {
  user = u;
  if (!u) return show("out");
  isTutor = u.user_metadata?.role === "tutor";
  show("me");
  $("[data-lead]").textContent = isTutor
    ? "This is what parents see before they book you. Your email and school stay private; parents see the name and details you choose here."
    : "Add your volunteering details so centres know who is applying.";
  tutorForm.hidden = !isTutor;
  try {
    const [t, v] = await Promise.all([isTutor ? store.tutor() : null, store.volunteer().catch(() => null)]);
    if (t) { profile = t.profile; tutorForm.dataset.link = t.link; fillTutor(); $("[data-next]").hidden = !profile; }
    fillVolunteer(v);
  } catch (e) {
    fillVolunteer(null);
    if (isTutor) { fillTutor(); fail(tutorForm, explain(e)); }
  }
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
