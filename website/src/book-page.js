// The booking page. Parents find a tutor and book one of their open hours; student tutors keep a
// profile and open or close hours on a week timetable. Everything is stored in Supabase
// (tables: tutor_profiles, tutor_private, slots, bookings; functions: book_slot, cancel_booking).
// All lessons are online: one hour on the tutor's own reusable Google Meet or Zoom link.
import "./style.css";
import "./daylight.css";
import { supabase } from "./supabase.js";
import { initAccount } from "./account.js";
import { EXAMS, examById, meetsBar, ROUTE_LABEL } from "./grades.js";
const EXAM_SHORT = { o_level: "O-Level", a_level: "A-Level", school: "school exam", ip: "IP", psle: "PSLE", ib: "IB", igcse: "IGCSE" };

const HOURS = Array.from({ length: 13 }, (_, i) => 8 + i);   // lessons can start 8am to 8pm
const WEEKS_AHEAD = 4;
const LEVELS = { Primary: [1, 2, 3, 4, 5, 6], Secondary: [1, 2, 3, 4, 5] };
const fDay = new Intl.DateTimeFormat("en-SG", { weekday: "short" });
const fDate = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short" });
const fLong = new Intl.DateTimeFormat("en-SG", { weekday: "long", day: "numeric", month: "long" });
const hourLabel = (h) => (h === 12 ? "12pm" : h > 12 ? `${h - 12}pm` : `${h}am`);
const timeRange = (d, mins = 60) => {
  const end = new Date(d.getTime() + mins * 60000);
  const t = (x) => x.toLocaleTimeString("en-SG", { hour: "numeric", minute: x.getMinutes() ? "2-digit" : undefined }).replace(/\s/g, "").toLowerCase();
  return `${t(d)} to ${t(end)}`;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const stageOf = (level) => (level.startsWith("Primary") ? "Primary" : "Secondary");
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const keyOf = (d) => d.toISOString();

const ERRORS = [
  [/just been taken/i, "Someone booked that hour a moment ago. Choose another lit hour."],
  [/overlaps/i, "That hour overlaps another of your open hours. Close the other one first."],
  [/Add your result for each subject/i, "Add your result for each subject you teach before you send it for checking."],
  [/tutor_results_meets_bar/i, "That grade is below what we need for this subject."],
  [/duplicate key|unique/i, "That hour is already open."],
  [/row-level security|permission/i, "Your account can't do that. Log out and log in again, then try once more."],
  [/fetch|network/i, "We couldn't reach the server. Check your connection and try again."],
];
// one reusable Google Meet or Zoom link per tutor
const MEET_LINK = /^https:\/\/(meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?\S*)?|([a-z0-9-]+\.)?zoom\.us\/(j|my)\/\S+)$/i;
const LINK_HELP = "Paste a Google Meet or Zoom link, like https://meet.google.com/abc-defg-hij or https://zoom.us/j/1234567890.";
const explain = (e) => {
  const hit = ERRORS.find(([re]) => re.test(e?.message || ""));
  if (hit) return hit[1];
  console.error(e);                                               // the raw message is for us, not for parents
  return "Something went wrong on our side. Try again in a minute, or use Report a problem at the bottom of the page.";
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

initAccount();
fillLevels();

let user = null, role = null, week = 0;
const views = $$("[data-view]");
const show = (name) => views.forEach((v) => { v.hidden = v.dataset.view !== name; });

if (!supabase) {
  show("out");
  $('[data-view="out"] p').textContent = "Accounts aren't set up on this copy of the site yet, so booking is switched off.";
} else {
  supabase.auth.getSession().then(({ data }) => route(data.session?.user || null));
  supabase.auth.onAuthStateChange((_e, session) => {
    const next = session?.user || null;
    if ((next?.id || null) !== (user?.id || null)) route(next);
  });
}

function route(u) {
  user = u;
  const who = $(".bar__who");
  $(".bar__messages").hidden = !u;   // chats open from bookings, so only signed-in people need the link
  if (!u) {
    role = null; who.hidden = true; $(".bar__admin").hidden = true;
    // signed out: parents can still look at tutors and open hours; booking asks them to log in
    week = 0;
    Parent.load().then((ok) => { if (user) return; document.body.classList.toggle("browsing", ok); show(ok ? "parent" : "out"); });
    return;
  }
  document.body.classList.remove("browsing");
  role = u.user_metadata?.role === "tutor" ? "tutor" : "parent";   // older "student" accounts book like parents
  const first = (u.user_metadata?.full_name || "").split(" ")[0];
  who.hidden = !first;
  who.textContent = first ? `${first}, ${role === "tutor" ? "student tutor" : "parent"}` : "";
  week = 0;
  show(role);
  supabase.rpc("is_admin").then(({ data }) => { $(".bar__admin").hidden = !data; });
  (role === "tutor" ? Tutor : Parent).load();
}

function fillLevels() {
  $$("[data-level-select]").forEach((sel) => {
    sel.innerHTML = '<option value="">Choose a level</option>' + Object.entries(LEVELS).map(([stage, ns]) =>
      `<optgroup label="${stage}">${ns.map((n) => `<option>${stage} ${n}</option>`).join("")}</optgroup>`).join("");
  });
}

// ---- the week timetable, shared by both views ----
function weekDays() {
  const start = startOfToday();
  start.setDate(start.getDate() + week * 7);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
}
function renderWeekNav(root) {
  $$("[data-week]", root).forEach((b) => {
    const dir = Number(b.dataset.week);
    b.disabled = dir < 0 ? week === 0 : week >= WEEKS_AHEAD - 1;
  });
}
// cellFor(date) returns { state: "open" | "booked" | "picked" | "", label, disabled }
function renderTimetable(el, cellFor) {
  const days = weekDays();
  const todayKey = startOfToday().getTime();
  let html = '<span aria-hidden="true"></span>';
  for (const d of days) {
    html += `<div class="tt__day${d.getTime() === todayKey ? " is-today" : ""}" aria-hidden="true">${fDay.format(d)}<strong>${d.getDate()}</strong></div>`;
  }
  const now = Date.now();
  for (const h of HOURS) {
    html += `<div class="tt__hour" aria-hidden="true">${hourLabel(h)}</div>`;
    for (const d of days) {
      const at = new Date(d); at.setHours(h, 0, 0, 0);
      const past = at.getTime() <= now;
      const c = cellFor(at, past);
      const name = `${fLong.format(at)}, ${hourLabel(h)}${c.label ? `, ${c.label}` : ""}`;
      html += `<button type="button" class="tt__cell${past ? " is-past" : ""}${c.state ? ` is-${c.state}` : ""}" data-at="${keyOf(at)}"
        aria-label="${esc(name)}"${c.pressed !== undefined ? ` aria-pressed="${c.pressed}"` : ""}${c.disabled || past ? " disabled" : ""}>${c.text || ""}</button>`;
    }
  }
  const focused = el.contains(document.activeElement) ? document.activeElement.dataset.at : null;
  el.innerHTML = html;
  if (focused) el.querySelector(`[data-at="${focused}"]`)?.focus({ preventScroll: true });
}
const weekEnd = () => { const d = startOfToday(); d.setDate(d.getDate() + WEEKS_AHEAD * 7); return d; };

// ---- lessons list, shared ----
const isOver = (b) => new Date(b.starts_at).getTime() + b.minutes * 60000 <= Date.now();
function renderLessons(el, rows, side) {
  const upcoming = rows.filter((b) => !isOver(b)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  renderPast(el, rows, side);
  if (!upcoming.length) {
    el.innerHTML = `<li class="lessons__empty">${side === "parent"
      ? `${rows.some(isOver) ? "No upcoming lessons." : "No lessons booked yet."} Choose a tutor above and tap a lit hour to book one.`
      : "No lessons booked yet. Open some hours on your week, and parents can book them."}</li>`;
    return;
  }
  el.innerHTML = upcoming.map((b) => {
    const at = new Date(b.starts_at);
    const who = side === "parent"
      ? `<strong>${esc(b.subject)} with ${esc(b.tutor_profiles?.display_name || "your tutor")}</strong><span>For ${esc(b.child_name)}, ${esc(b.level)}</span>`
      : `<strong>${esc(b.subject)} for ${esc(b.child_name)}, ${esc(b.level)}</strong><span>Booked by ${esc(b.parent_name || "a parent")}</span>`;
    const note = b.note ? `<span class="lesson__note">"${esc(b.note)}"</span>` : "";
    const link = b.meeting_link
      ? `<a class="btn btn--primary btn--small" href="${esc(b.meeting_link)}" target="_blank" rel="noopener">Join video call</a>`
      : side === "parent"
        ? '<span class="lesson__opens">The tutor will add the call link before the lesson.</span>'
        : '<span class="lesson__opens">Add your video call link to your profile.</span>';
    return `<li class="lesson">
      <p class="lesson__when">${fLong.format(at)}<span>${timeRange(at, b.minutes)}, online</span></p>
      <p class="lesson__what">${who}${note}</p>
      <div class="lesson__acts">${link}<button type="button" class="btn btn--quiet btn--small" data-cancel="${b.id}">Cancel lesson</button>
        <a class="lesson__report" href="${reportHref(b, at)}">Report a problem</a></div>
      <div class="lesson__sure" data-sure="${b.id}" hidden>
        <p>${side === "parent"
          ? `Cancel this lesson? ${esc(b.tutor_profiles?.display_name || "The tutor")}'s hour opens up for other families. We don't message the tutor yet, so let them know too if you can.`
          : `Cancel this lesson? ${esc(b.parent_name || "The parent")} won't get a message from us yet, so tell them yourself before the lesson.`}</p>
        <p class="error" role="alert" hidden></p>
        <div class="lesson__acts"><button type="button" class="btn btn--primary btn--small" data-cancel-yes="${b.id}">Yes, cancel it</button>
          <button type="button" class="btn btn--quiet btn--small" data-cancel-no="${b.id}">Keep the lesson</button></div>
      </div>
    </li>`;
  }).join("");
}
// the last ten lessons that have already happened, newest first
function renderPast(el, rows, side) {
  const past = rows.filter(isOver).sort((a, b) => b.starts_at.localeCompare(a.starts_at)).slice(0, 10);
  let box = el.parentElement.querySelector(".past");
  if (!past.length) { box?.remove(); return; }
  if (!box) {
    box = document.createElement("details");
    box.className = "past";
    el.after(box);
  }
  box.innerHTML = `<summary>Past lessons (${past.length})</summary><ul class="lessons__list">${past.map((b) => {
    const at = new Date(b.starts_at);
    const what = side === "parent"
      ? `${esc(b.subject)} with ${esc(b.tutor_profiles?.display_name || "your tutor")}, for ${esc(b.child_name)}`
      : `${esc(b.subject)} for ${esc(b.child_name)}, ${esc(b.level)}`;
    const again = side === "parent" ? `<button type="button" class="btn btn--quiet btn--small" data-again="${b.tutor_id}">Book again</button>` : "";
    return `<li class="lesson lesson--past"><p class="lesson__when">${fLong.format(at)}<span>${timeRange(at, b.minutes)}</span></p>
      <p class="lesson__what"><strong>${what}</strong></p><div class="lesson__acts">${again}<a class="lesson__report" href="${reportHref(b, at)}">Report a problem</a></div></li>`;
  }).join("")}</ul>`;
}
// a prefilled email to the team about one lesson
const REPORT_TO = "hello@studenttutor.example";
function reportHref(b, at) {
  const subject = `Report a problem: lesson on ${fLong.format(at)}`;
  const body = `Lesson: ${b.subject} for ${b.child_name}, ${fLong.format(at)}, ${timeRange(at, b.minutes)}\nLesson reference: ${b.id}\n\nWhat happened:\n`;
  return `mailto:${REPORT_TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
// Cancel lesson asks inside the lesson row (no browser pop-up), then cancels
function wireCancel(list, after) {
  list.addEventListener("click", async (e) => {
    const ask = e.target.closest("[data-cancel]"), yes = e.target.closest("[data-cancel-yes]"), no = e.target.closest("[data-cancel-no]");
    if (ask) {
      const sure = $(`[data-sure="${ask.dataset.cancel}"]`, list);
      sure.hidden = false;
      $("[data-cancel-no]", sure).focus();
    }
    if (no) {
      $(`[data-sure="${no.dataset.cancelNo}"]`, list).hidden = true;
      $(`[data-cancel="${no.dataset.cancelNo}"]`, list)?.focus();
    }
    if (yes) {
      const sure = $(`[data-sure="${yes.dataset.cancelYes}"]`, list), err = $(".error", sure);
      yes.disabled = true; yes.textContent = "Cancelling…";
      const { error } = await supabase.rpc("cancel_booking", { p_booking: yes.dataset.cancelYes });
      if (error) { yes.disabled = false; yes.textContent = "Yes, cancel it"; err.textContent = explain(error); err.hidden = false; return; }
      after();
    }
  });
}

// =====================================================================
// Parent: filter, pick a tutor, pick a lit hour, book it
// =====================================================================
const Parent = (() => {
  const root = $('[data-view="parent"]');
  const picks = $(".picks", root);
  const tt = $('[data-tt="parent"]', root);
  const ttH = $("#p-tt-h");
  const form = $(".confirm", root);
  const err = $(".error", form);
  const filter = { subject: "", level: "" };
  let tutors = [], slots = [], bookings = [], tutor = null, picked = null, wired = false;

  async function load() {
    if (!wired) wire();
    // signed out, the public functions give only checked tutors' public details and their free hours
    const [t, s, b] = await Promise.all(user ? [
      supabase.from("tutor_profiles").select("id, display_name, school, about, subjects, stages, rate, status").eq("status", "approved"),   // only checked tutors are listed
      supabase.from("slots").select("*").eq("booked", false).gt("starts_at", new Date().toISOString()).lt("starts_at", weekEnd().toISOString()).order("starts_at"),
      supabase.from("bookings").select("*, tutor_profiles(display_name)").eq("parent_id", user.id),
    ] : [
      supabase.rpc("public_tutors"),
      supabase.rpc("public_open_slots", { p_until: weekEnd().toISOString() }),
      Promise.resolve({ data: [] }),
    ]);
    const fail = t.error || s.error || b.error;
    if (fail && !user) return false;                              // public browsing isn't switched on yet: show the log-in page
    if (fail) { picks.innerHTML = `<p class="picks__empty">${esc(explain(fail))}</p>`; return; }
    tutors = t.data; slots = s.data; bookings = b.data;
    if (user) await attachResults(tutors);
    if (tutor) tutor = tutors.find((x) => x.id === tutor.id) || null;
    renderList();
    renderTimes();
    renderLessons($('[data-lessons="parent"]'), bookings, "parent");
    resumePending();
    return true;
  }
  // signed in, checked grades come straight from tutor_results (approved tutors' rows are readable);
  // signed out, public_tutors() already carries them. Before the verification change is live this
  // read fails, and the cards fall back to "Grades checked".
  async function attachResults(list) {
    const { data, error } = await supabase.from("tutor_results").select("tutor_id, subject, exam, grade, verified_by_route")
      .in("tutor_id", list.map((x) => x.id)).not("verified_by_route", "is", null);
    if (error) return;
    for (const x of list) x.results = data.filter((r) => r.tutor_id === x.id).map((r) => ({ subject: r.subject, exam: r.exam, grade: r.grade, route: r.verified_by_route }));
  }
  // an hour tapped before logging in is picked again once they're in
  const PENDING = "st:pending-hour";
  function resumePending() {
    let p = null;
    try { p = JSON.parse(sessionStorage.getItem(PENDING) || "null"); } catch {}
    if (!p || !user) return;
    try { sessionStorage.removeItem(PENDING); } catch {}
    if (!tutors.some((t) => t.id === p.tutor)) return;
    pickTutor(p.tutor);
    pickHour(p.at);
  }

  function matching() {
    return tutors.filter((t) => (!filter.subject || t.subjects.includes(filter.subject)) && (!filter.level || t.stages.includes(stageOf(filter.level))))
      .map((t) => ({ t, next: slots.find((s) => s.tutor_id === t.id) }))
      .sort((a, b) => (a.next ? 0 : 1) - (b.next ? 0 : 1) || (a.next?.starts_at || "").localeCompare(b.next?.starts_at || "") || a.t.display_name.localeCompare(b.t.display_name));
  }

  function renderList() {
    const list = matching();
    if (!list.length) {
      picks.innerHTML = `<p class="picks__empty">${tutors.length
        ? "No tutors teach this yet. Choose another subject or level."
        : "No tutors have joined yet. Check back soon."}</p>`;
      return;
    }
    picks.innerHTML = list.map(({ t, next }) => {
      const meta = [t.school, t.subjects.join(", "), t.stages.join(" and ")].filter(Boolean).join(", ");
      const when = next ? `Next open: ${fLong.format(new Date(next.starts_at))}, ${hourLabel(new Date(next.starts_at).getHours())}` : "No open hours in the next four weeks";
      return `<button type="button" class="pick" role="radio" aria-checked="${tutor?.id === t.id}" data-tutor="${t.id}">
        <span class="pick__name">${esc(t.display_name)}</span><span class="pick__rate">S$${t.rate} an hour</span>
        ${gradeBadges(t)}
        <span class="pick__meta">${esc(meta)}</span>
        ${t.about ? `<span class="pick__about">${esc(t.about)}</span>` : ""}
        <span class="pick__next${next ? "" : " is-none"}">${when}</span>
      </button>`;
    }).join("");
  }

  // one badge per checked subject, the subjects the parent filtered for first
  function gradeBadges(t) {
    const rs = (t.results || []).slice().sort((a, b) => (b.subject === filter.subject) - (a.subject === filter.subject) || a.subject.localeCompare(b.subject));
    if (!rs.length) return `<span class="pick__check">Grades checked</span>`;
    return `<span class="pick__grades" aria-label="Checked grades">${rs.map((r) => {
      const e = examById(r.exam), grade = e?.marks ? `${r.grade}%` : r.grade;
      return `<span class="grade" title="${esc(ROUTE_LABEL[r.route] || "Checked")}"><span class="grade__subject">${esc(r.subject)}</span> <strong class="grade__mark">${esc(grade)}</strong> <span class="grade__exam">${esc(EXAM_SHORT[r.exam] || "")}</span></span>`;
    }).join("")}</span>`;
  }

  function renderTimes() {
    renderWeekNav(root);
    tt.classList.toggle("is-off", !tutor);
    ttH.textContent = tutor ? `${tutor.display_name}'s open hours` : "Choose a tutor to see their hours";
    const open = new Map(slots.filter((s) => tutor && s.tutor_id === tutor.id).map((s) => [new Date(s.starts_at).toISOString(), s]));
    renderTimetable(tt, (at) => {
      const s = open.get(keyOf(at));
      if (!s) return { disabled: true };
      if (picked?.id === s.id) return { state: "picked", label: "chosen", text: "Chosen" };
      return { state: "open", label: "open, tap to book" };
    });
  }

  function pickTutor(id) {
    tutor = tutors.find((t) => t.id === id) || null;
    picked = null;
    form.hidden = true;
    // jump to the week with this tutor's next open hour
    const next = slots.find((s) => s.tutor_id === id);
    if (next) week = Math.min(WEEKS_AHEAD - 1, Math.floor((new Date(next.starts_at) - startOfToday()) / (7 * 864e5)));
    renderList();
    renderTimes();
    if (matchMedia("(max-width: 900px)").matches) $(".find__times", root).scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function pickHour(at) {
    const s = slots.find((x) => x.tutor_id === tutor?.id && new Date(x.starts_at).toISOString() === at);
    if (!s) return;
    if (!user) {
      try { sessionStorage.setItem(PENDING, JSON.stringify({ tutor: tutor.id, at })); } catch {}
      $('[data-view="out"] [data-account="signup"]').click();     // the account panel, set to Parent
      return;
    }
    picked = s;
    const d = new Date(s.starts_at);
    $(".confirm__h", form).textContent = `${fLong.format(d)}, ${timeRange(d, s.minutes)}, with ${tutor.display_name}`;
    const subjects = filter.subject && tutor.subjects.includes(filter.subject) ? [filter.subject, ...tutor.subjects.filter((x) => x !== filter.subject)] : tutor.subjects;
    form.subject.innerHTML = subjects.map((x) => `<option>${esc(x)}</option>`).join("");
    if (filter.level) form.level.value = filter.level;
    renderKids();
    err.hidden = true;
    form.hidden = false;
    renderTimes();
    form.child.focus({ preventScroll: true });
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function renderKids() {
    const seen = new Map();
    [...bookings].sort((a, b) => b.starts_at.localeCompare(a.starts_at)).forEach((b) => {
      const k = b.child_name.trim().toLowerCase();
      if (b.child_name && !seen.has(k)) seen.set(k, [b.child_name.trim(), b.level]);
    });
    let box = $(".kids", form);
    if (!box) {
      box = document.createElement("div");
      box.className = "kids";
      form.child.closest(".field-row").before(box);
    }
    box.hidden = !seen.size;
    box.innerHTML = seen.size ? `<span class="field__label" id="kids-l">Booking for</span><div class="chips" role="group" aria-labelledby="kids-l">${
      [...seen.values()].slice(0, 6).map(([n, l]) => `<button type="button" class="chip" data-kid="${esc(JSON.stringify([n, l]))}">${esc(n)}${l ? `, ${esc(l)}` : ""}</button>`).join("")}</div>` : "";
    const last = [...seen.values()][0];
    if (last && !form.child.value) { form.child.value = last[0]; if (!filter.level && last[1]) form.level.value = last[1]; }
  }
  function wire() {
    wired = true;
    $('[data-filter="subject"]', root).addEventListener("click", (e) => {
      const c = e.target.closest(".chip"); if (!c) return;
      $$(".chip", c.parentElement).forEach((x) => x.setAttribute("aria-checked", String(x === c)));
      filter.subject = c.dataset.value;
      renderList();
    });
    $("#f-level").addEventListener("change", (e) => { filter.level = e.target.value; renderList(); });
    picks.addEventListener("click", (e) => { const p = e.target.closest("[data-tutor]"); if (p) pickTutor(p.dataset.tutor); });
    tt.addEventListener("click", (e) => { const c = e.target.closest(".tt__cell.is-open"); if (c) pickHour(c.dataset.at); });
    $$("[data-week]", root).forEach((b) => b.addEventListener("click", () => { week += Number(b.dataset.week); renderTimes(); }));
    $("[data-cancel-pick]", form).addEventListener("click", () => { picked = null; form.hidden = true; renderTimes(); });
    wireCancel($('[data-lessons="parent"]'), load);
    // Book again, from Past lessons: show that tutor's hours
    $(".lessons", root).addEventListener("click", (e) => {
      const b = e.target.closest("[data-again]"); if (!b) return;
      if (!tutors.some((t) => t.id === b.dataset.again)) { b.replaceWith(Object.assign(document.createElement("span"), { className: "lesson__opens", textContent: "This tutor isn't taking bookings right now." })); return; }
      pickTutor(b.dataset.again);
      $(".find__times", root).scrollIntoView({ behavior: "smooth", block: "start" });
    });
    // tap a child you've booked for before to fill in their name and level
    form.addEventListener("click", (e) => {
      const k = e.target.closest("[data-kid]"); if (!k) return;
      const [name, level] = JSON.parse(k.dataset.kid);
      form.child.value = name;
      if (level) form.level.value = level;
      err.hidden = true;
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const child = form.child.value.trim(), level = form.level.value;
      let msg = "";
      if (!picked) msg = "Choose a lit hour on the timetable first.";
      else if (!child) msg = "Add your child's name so the tutor knows who to expect.";
      else if (!level) msg = "Choose your child's level.";
      if (msg) { err.textContent = msg; err.hidden = false; return; }
      const btn = $('[type="submit"]', form), label = btn.textContent;
      btn.disabled = true; btn.textContent = "Booking…";
      const { error } = await supabase.rpc("book_slot", {
        p_slot: picked.id, p_child: child, p_subject: form.subject.value, p_level: level, p_note: form.note.value.trim(),
      });
      btn.disabled = false; btn.textContent = label;
      if (error) { err.textContent = explain(error); err.hidden = false; if (/taken/i.test(error.message)) { picked = null; load(); } return; }
      const d = new Date(picked.starts_at), name = tutor.display_name;
      picked = null;
      form.reset();
      form.hidden = true;
      await load();
      const note = document.createElement("p");
      note.className = "done-note";
      note.setAttribute("role", "status");
      note.innerHTML = `<strong>Booked: ${esc(fLong.format(d))}, ${esc(timeRange(d))}, with ${esc(name)}.</strong>The video call link is in Your lessons below.`;
      $(".done-note", root)?.remove();
      form.after(note);
    });
  }


  return { load };
})();

// =====================================================================
// Student tutor: profile, then open and close hours
// =====================================================================
const Tutor = (() => {
  const root = $('[data-view="tutor"]');
  const form = $(".profile", root);
  const err = $(".error", form), saved = $(".saved", form);
  const tt = $('[data-tt="tutor"]', root);
  const ttErr = $(".tt-error", root), ttSaved = $(".tt-saved", root), gate = $(".tt-gate", root);
  let profile = null, mine = [], bookings = [], busy = new Set(), wired = false;

  // the full profile row comes through a function: parents can only read the public columns
  const readProfile = async () => {
    const { data, error } = await supabase.rpc("my_tutor_profile");
    return { data: data?.[0] || null, error };
  };

  async function load() {
    if (!wired) wire();
    const [p, l, s, b, g] = await Promise.all([
      readProfile(),
      supabase.from("tutor_private").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("slots").select("*").eq("tutor_id", user.id).gt("starts_at", startOfToday().toISOString()).order("starts_at"),
      supabase.from("bookings").select("*").eq("tutor_id", user.id),
      supabase.from("guardian_requests").select("token, guardian_name, guardian_contact, agreed_at").eq("tutor_id", user.id).order("created_at", { ascending: false }).limit(1),
    ]);
    const fail = p.error || l.error || s.error || b.error;
    if (fail) { ttErr.textContent = explain(fail); ttErr.hidden = false; return; }
    profile = p.data; mine = s.data; bookings = b.data; myLink = l.data?.meeting_link || "";
    request = g.data?.[0] || null;
    fillForm(profile, l.data);
    renderTimes();
    await loadFiles();
    renderCheck();
    renderLessons($('[data-lessons="tutor"]'), bookings, "tutor");
  }

  function fillForm(p, priv) {
    form.full_name.value = p?.full_name || user.user_metadata?.full_name || "";
    form.school.value = p?.school || "";
    form.rate.value = p?.rate ?? 25;
    form.about.value = p?.about || "";
    form.meeting_link.value = priv?.meeting_link || "";
    for (const [key, vals] of [["subjects", p?.subjects || []], ["stages", p?.stages || []]]) {
      $$(`[data-multi="${key}"] .chip`, form).forEach((c) => c.setAttribute("aria-checked", String(vals.includes(c.dataset.value))));
    }
  }
  const picked = (key) => $$(`[data-multi="${key}"] .chip[aria-checked="true"]`, form).map((c) => c.dataset.value);

  function renderTimes() {
    renderWeekNav(root);
    const days = weekDays(), from = days[0].getTime(), to = from + 7 * 864e5;
    const thisWeek = mine.filter((s) => { const t = new Date(s.starts_at).getTime(); return t >= from && t < to && t > Date.now(); });
    $(".repeat", root).hidden = !profile || !thisWeek.length || week >= WEEKS_AHEAD - 1;
    gate.hidden = !!profile;
    $(".desk", root).classList.toggle("has-profile", !!profile);
    tt.classList.toggle("is-off", !profile);
    const byTime = new Map(mine.map((s) => [new Date(s.starts_at).toISOString(), s]));
    renderTimetable(tt, (at) => {
      const k = keyOf(at), s = byTime.get(k);
      const b = s?.booked && bookings.find((x) => x.slot_id === s.id);
      if (s?.booked) return { state: "booked", label: `booked${b ? ` by ${b.parent_name || "a parent"}` : ""}`, text: "Booked", disabled: true };
      if (busy.has(k)) return { state: s ? "open is-busy" : "busy", label: "saving", pressed: !!s };
      return s ? { state: "open", label: "open, tap to close", pressed: true } : { label: "closed, tap to open", pressed: false };
    });
  }

  // copy this week's open hours to every later week in the booking window
  async function repeatWeek(btn) {
    const days = weekDays(), from = days[0].getTime(), to = from + 7 * 864e5, end = weekEnd().getTime();
    const have = new Set(mine.map((s) => new Date(s.starts_at).toISOString()));
    const want = [];
    for (const s of mine) {
      const t = new Date(s.starts_at);
      if (t.getTime() < from || t.getTime() >= to) continue;
      for (let n = 1; ; n++) {
        const d = new Date(t); d.setDate(t.getDate() + 7 * n);   // same weekday and clock time
        if (d.getTime() >= end) break;
        const k = d.toISOString();
        if (!have.has(k)) { have.add(k); want.push(k); }
      }
    }
    ttErr.hidden = true; ttSaved.hidden = true;
    if (!want.length) { ttSaved.textContent = "The later weeks already have these hours open."; ttSaved.hidden = false; return; }
    btn.disabled = true; btn.textContent = "Opening hours…";
    // one insert per hour, so an hour that clashes doesn't stop the rest
    const res = await Promise.all(want.map((k) => supabase.from("slots").insert({ tutor_id: user.id, starts_at: k, minutes: 60 }).select().single()));
    btn.disabled = false; btn.textContent = "Open the same hours every week";
    const ok = res.filter((r) => !r.error).map((r) => r.data), bad = res.length - ok.length;
    mine.push(...ok);
    ttSaved.textContent = `Opened ${ok.length} more ${ok.length === 1 ? "hour" : "hours"} in the coming weeks.${bad ? ` ${bad} couldn't be opened because they clash with other hours.` : ""}`;
    ttSaved.hidden = false;
    renderTimes();
  }
  async function toggle(at) {
    if (!profile || busy.has(at)) return;
    ttErr.hidden = true;
    const s = mine.find((x) => new Date(x.starts_at).toISOString() === at);
    busy.add(at); renderTimes();
    const { data, error } = s
      ? await supabase.from("slots").delete().eq("id", s.id).select()
      : await supabase.from("slots").insert({ tutor_id: user.id, starts_at: at, minutes: 60 }).select().single();
    busy.delete(at);
    if (error) { ttErr.textContent = explain(error); ttErr.hidden = false; }
    else if (s) {
      if (!data?.length) { ttErr.textContent = "A parent booked that hour a moment ago, so it stays open. It's in Booked lessons below."; ttErr.hidden = false; return load(); }
      mine = mine.filter((x) => x.id !== s.id);
    } else mine.push(data);
    renderTimes();
  }

  function wire() {
    wired = true;
    wireCheck();
    $$("[data-multi] .chip", form).forEach((c) => c.addEventListener("click", () => {
      c.setAttribute("aria-checked", String(c.getAttribute("aria-checked") !== "true"));
      err.hidden = true; saved.hidden = true;
    }));
    tt.addEventListener("click", (e) => { const c = e.target.closest(".tt__cell:not(:disabled)"); if (c) { ttSaved.hidden = true; toggle(c.dataset.at); } });
    $("[data-repeat]", root).addEventListener("click", (e) => repeatWeek(e.currentTarget));
    $$("[data-week]", root).forEach((b) => b.addEventListener("click", () => { week += Number(b.dataset.week); renderTimes(); }));
    wireCancel($('[data-lessons="tutor"]'), load);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      saved.hidden = true;
      const row = {
        full_name: form.full_name.value.trim(), school: form.school.value.trim(), about: form.about.value.trim(),
        subjects: picked("subjects"), stages: picked("stages"), rate: Number(form.rate.value), updated_at: new Date().toISOString(),
      };
      const link = form.meeting_link.value.trim();
      let msg = "";
      if (!row.full_name) msg = "Add the name parents will see.";
      else if (!row.subjects.length) msg = "Choose at least one subject you teach.";
      else if (!row.stages.length) msg = "Choose Primary, Secondary, or both.";
      else if (!(row.rate >= 10 && row.rate <= 200)) msg = "Set a rate between S$10 and S$200 an hour.";
      else if (link && !MEET_LINK.test(link)) msg = LINK_HELP;
      if (msg) { err.textContent = msg; err.hidden = false; return; }
      err.hidden = true;
      const btn = $('[type="submit"]', form), label = btn.textContent;
      btn.disabled = true; btn.textContent = "Saving…";
      const a = profile
        ? await supabase.from("tutor_profiles").update(row).eq("id", user.id)
        : await supabase.from("tutor_profiles").insert({ id: user.id, ...row });
      const b = a.error ? a : await supabase.from("tutor_private").upsert({ id: user.id, meeting_link: link });
      const c = a.error || b.error ? {} : await readProfile();
      btn.disabled = false; btn.textContent = label;
      if (a.error || b.error || c.error) { err.textContent = explain(a.error || b.error || c.error); err.hidden = false; return; }
      const first = !profile;
      profile = c.data;
      myLink = link;
      renderCheck();
      saved.textContent = !link ? "Profile saved. Add your video call link too, so parents can join your lessons."
        : first ? "Profile saved. Now tap the hours you can teach." : "Profile saved.";
      saved.hidden = false;
      renderTimes();
    });
  }

  // ---- Get checked: report card, age, guardian consent, send for checking ----
  const check = $(".check", root);
  const checkErr = $(".error", check);
  const fileInput = $(".file-btn__input", check);
  const guardian = $(".guardian", check);
  let verifyLive = true, files = [], results = [], myLink = "", age = null, request = null;
  const STATUS = {
    none: ["Get checked before parents can see you", "Save your profile first. Then upload your latest results and send them for checking."],
    draft: ["Get checked before parents can see you", "A person on the Student Tutor team checks your results against your report card. Until then, parents can't see your profile or your hours."],
    pending: ["Waiting for a check", "The team is checking your results. You can keep opening hours; parents see them once you're approved."],
    approved: ["Grades checked", "Parents can see your profile and book your open hours."],
    rejected: ["Not approved yet", "Fix what the note below says, then send it again."],
  };
  const editable = () => !!profile && (profile.status === "draft" || profile.status === "rejected");
  const shown = (name) => name.replace(/^\d+-/, "");
  const linkFor = (token) => new URL(`./consent.html?t=${token}`, location.href).href;
  const fDay2 = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "long" });

  async function loadFiles() {
    const [{ data, error }, r] = await Promise.all([
      supabase.storage.from("report-cards").list(user.id, { sortBy: { column: "created_at", order: "asc" } }),
      supabase.from("tutor_results").select("*").eq("tutor_id", user.id),
    ]);
    files = error ? [] : (data || []).filter((f) => f.name && !f.name.startsWith("."));
    results = r.error ? [] : r.data;
    // until the verification migration is run, the old flow (report card only) keeps working
    verifyLive = !r.error;
  }

  // ---- Results: one grade per subject, at or above the A2 bar ----
  const resultsList = $(".results__list", check);
  const resultsMsg = $(".results__msg", check);
  const draftExam = {};   // exam picked for a subject before a grade is chosen
  const examLabel = (id) => examById(id)?.label || id;

  function gradeControl(subject, exam, grade) {
    const e = examById(exam);
    if (!e) return "";
    const id = `g-${subject}`;
    if (e.marks) return `<input id="${id}" class="result__grade" data-grade inputmode="numeric" maxlength="3" placeholder="Mark %" value="${esc(grade || "")}" aria-label="${esc(subject)} mark in percent" />`;
    return `<select id="${id}" class="result__grade" data-grade aria-label="${esc(subject)} grade"><option value="">Grade</option>${e.grades.map((g) => `<option${g === grade ? " selected" : ""}>${g}</option>`).join("")}</select>`;
  }

  function renderResults() {
    $(".results", check).hidden = !verifyLive;
    $("[data-opencert]", check).closest(".field").hidden = !verifyLive || !editable();
    if (!verifyLive) return;
    const subjects = profile?.subjects || [];
    if (!subjects.length) { resultsList.innerHTML = '<li class="files__empty">Choose your subjects in your profile first.</li>'; return; }
    resultsList.innerHTML = subjects.map((subject) => {
      const r = results.find((x) => x.subject === subject);
      const state = r?.verified_by_route ? `<span class="result__ok">${ROUTE_LABEL[r.verified_by_route]}</span>` : "";
      if (!editable() || r?.verified_by_route === "opencerts") {
        return `<li class="result"><span class="result__subj">${esc(subject)}</span><span>${r ? `${esc(examLabel(r.exam))}, ${esc(r.grade)}${examById(r.exam)?.marks ? "%" : ""}` : "No result yet"}</span>${state}</li>`;
      }
      const exam = draftExam[subject] || r?.exam || "";
      return `<li class="result" data-subject="${esc(subject)}"><span class="result__subj">${esc(subject)}</span>
        <select class="result__exam" data-exam aria-label="${esc(subject)}: which result"><option value="">Which result?</option>${EXAMS.map((e) => `<option value="${e.id}"${e.id === exam ? " selected" : ""}>${e.label}</option>`).join("")}</select>
        ${gradeControl(subject, exam, r?.exam === exam ? r.grade : "")}
        <span class="result__need">${exam ? `Needs ${examById(exam).need}` : ""}</span>${state}</li>`;
    }).join("");
  }

  function sayResult(text) { resultsMsg.textContent = text; resultsMsg.hidden = !text; }

  async function saveResult(row) {
    const subject = row.dataset.subject;
    const exam = $("[data-exam]", row).value, grade = $("[data-grade]", row)?.value.trim().toUpperCase() || "";
    sayResult("");
    if (!exam || !grade) return;
    if (!meetsBar(exam, grade)) {
      sayResult(`${subject}: ${examLabel(exam)} needs ${examById(exam).need} to teach it here. Take ${subject} off your subjects, or use a better result.`);
      return;
    }
    const { error } = await supabase.from("tutor_results").upsert({ tutor_id: user.id, subject, exam, grade }, { onConflict: "tutor_id,subject" });
    if (error) { sayResult(explain(error)); return; }
    delete draftExam[subject];
    await loadFiles(); renderCheck();
  }

  async function uploadOpenCert(file) {
    sayResult("");
    if (!file) return;
    let certificate;
    try { certificate = JSON.parse(await file.text()); } catch { sayResult("That isn't a SEAB results file. It should end in .opencert."); return; }
    sayResult("Checking with SEAB's digital signature…");
    const { data, error } = await supabase.functions.invoke("report-cards", { body: { action: "opencert", certificate } });
    if (error || data?.error) { sayResult(`That didn't work: ${data?.error || error.message}. Try again, or enter your grades below.`); return; }
    if (!data.ok) { sayResult(data.reason); return; }
    sayResult(`Verified by SEAB: ${data.verified.map((v) => `${v.subject} ${v.grade}`).join(", ")}.`);
    await loadFiles(); renderCheck();
  }

  function renderGuardian() {
    const minor = age === "13-17";
    guardian.hidden = !profile || !minor || (!editable() && !profile.guardian_name);
    if (guardian.hidden) return;
    $("#g-name").value ||= profile.guardian_name || "";
    $("#g-contact").value ||= profile.guardian_contact || "";
    const agreed = profile.guardian_consent && profile.age_band === "13-17";
    const state = $(".guardian__state", guardian);
    guardian.classList.toggle("is-agreed", agreed);
    state.textContent = agreed
      ? `${profile.guardian_consent_name} agreed on ${fDay2.format(new Date(profile.guardian_consent_at))}.`
      : request && !request.agreed_at ? `Waiting for ${request.guardian_name} to open the link and agree.` : "";
    state.hidden = !state.textContent;
    const waiting = !agreed && request && !request.agreed_at;
    $("[data-guardian-link]", guardian).textContent = waiting ? "Make a new link" : "Make the link for your parent";
    $("[data-guardian-link]", guardian).hidden = agreed;
    $("[data-guardian-refresh]", guardian).hidden = !waiting;
    const share = $(".guardian__share", guardian);
    share.hidden = !waiting || !editable();
    if (waiting) {
      const url = linkFor(request.token);
      const msg = `Hi, I'd like to tutor younger students online on Student Tutor. Please read this and agree if you're happy for me to: ${url}`;
      $("#g-link").value = url;
      // the phone's own share sheet, so the tutor picks the app; no WhatsApp link from us
      const shareBtn = $("[data-share-link]", guardian);
      shareBtn.hidden = !navigator.share;
      shareBtn.onclick = () => navigator.share({ title: "Please agree to my tutoring on Student Tutor", text: msg }).catch(() => {});
      const mail = $("[data-mail]", guardian), email = request.guardian_contact.includes("@") ? request.guardian_contact : "";
      mail.hidden = !email;
      if (email) mail.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Please agree to my tutoring on Student Tutor")}&body=${encodeURIComponent(msg)}`;
    }
  }

  function renderCheck() {
    const status = profile ? profile.status : "none";
    check.dataset.status = status;
    const [h, text] = STATUS[status];
    $(".check__h", check).textContent = h;
    $(".check__text", check).textContent = text;
    const note = $(".check__note", check);
    note.hidden = !(status === "rejected" && profile.review_note);
    note.textContent = profile?.review_note ? `Note from the team: ${profile.review_note}` : "";
    $(".check__body", check).hidden = status === "none" || status === "approved";
    $$("[data-editable]", check).forEach((el) => { el.hidden = !editable(); });
    if (age === null && profile?.age_band) age = profile.age_band;
    $$("[data-age] .chip", check).forEach((c) => c.setAttribute("aria-checked", String(c.dataset.value === age)));
    $(".age-stop", check).hidden = age !== "u13" || !editable();
    $("[data-submit-check]", check).hidden = !editable() || age === "u13";
    renderGuardian();
    renderResults();
    const list = $(".files", check);
    list.innerHTML = files.length
      ? files.map((f) => `<li class="file"><button type="button" class="file__open" data-open="${esc(f.name)}">${esc(shown(f.name))}</button>${editable() ? `<button type="button" class="file__drop" data-drop="${esc(f.name)}" aria-label="Take off ${esc(shown(f.name))}">Take off</button>` : ""}</li>`).join("")
      : `<li class="files__empty">${editable() ? "No file yet. Upload your latest report card or results slip." : "No file uploaded."}</li>`;
  }

  async function upload(file) {
    checkErr.hidden = true;
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { checkErr.textContent = "That file is over 10 MB. Use a smaller PDF or a photo."; checkErr.hidden = false; return; }
    const safe = file.name.replace(/[^\w.-]+/g, "-").slice(-80);
    const label = $(".file-btn", check);
    label.classList.add("is-busy");
    const name = `${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from("report-cards").upload(`${user.id}/${name}`, file, { contentType: file.type });
    label.classList.remove("is-busy");
    fileInput.value = "";
    if (error) { checkErr.textContent = /mime|type/i.test(error.message) ? "Upload a PDF or a photo (JPG, PNG, WEBP or HEIC)." : explain(error); checkErr.hidden = false; return; }
    await loadFiles(); renderCheck();
    // the server checks the file for our team; the tutor only hears about a visible NRIC
    const { data } = await supabase.functions.invoke("report-cards", { body: { action: "check", file: name } });
    if (data?.has_nric) { checkErr.textContent = "Your NRIC or birth certificate number is readable on this file. Take it off, cover the number, and upload it again."; checkErr.hidden = false; }
  }

  // saving the age band; a change of band clears any guardian consent (the database does this too)
  async function saveAge(value) {
    age = value; checkErr.hidden = true;
    if (value !== "u13" && profile && profile.age_band !== value) {
      const { error } = await supabase.from("tutor_profiles").update({ age_band: value }).eq("id", user.id);
      if (error) { checkErr.textContent = explain(error); checkErr.hidden = false; return; }
      const r = await readProfile(); if (r.data) profile = r.data;
      request = null;
    }
    renderCheck();
  }

  async function makeLink() {
    checkErr.hidden = true;
    const name = $("#g-name").value.trim(), contact = $("#g-contact").value.trim();
    if (!name || !contact) { checkErr.textContent = "Add your parent or guardian's name and their phone or email."; checkErr.hidden = false; return; }
    const btn = $("[data-guardian-link]", guardian);
    btn.disabled = true;
    const { data: token, error } = await supabase.rpc("request_guardian_consent", { p_name: name, p_contact: contact });
    btn.disabled = false;
    if (error) { checkErr.textContent = explain(error); checkErr.hidden = false; return; }
    request = { token, guardian_name: name, guardian_contact: contact, agreed_at: null };
    const r = await readProfile(); if (r.data) profile = r.data;
    renderCheck();
    $("#g-link").select();
  }

  async function refreshConsent() {
    const r = await readProfile(); if (r.data) profile = r.data;
    if (profile.guardian_consent) request = { ...request, agreed_at: profile.guardian_consent_at };
    renderCheck();
    if (!profile.guardian_consent) { checkErr.textContent = "They haven't agreed yet. Check that they got the link."; checkErr.hidden = false; }
  }

  async function submitCheck() {
    checkErr.hidden = true;
    let msg = "";
    if (!profile) msg = "Save your profile first.";
    else if (!myLink) msg = "Add your video call link to your profile and save it first.";
    else if (verifyLive && (profile.subjects || []).some((s) => !results.find((r) => r.subject === s))) msg = `Add your result for ${(profile.subjects || []).filter((s) => !results.find((r) => r.subject === s)).join(", ")}.`;
    else if ((profile.stages || []).includes("Secondary") && results.some((r) => examById(r.exam)?.primaryOnly && r.verified_by_route !== "opencerts")) msg = "PSLE results only cover primary lessons. Untick Secondary in your profile, or use a secondary school result.";
    else if (!files.length && (!verifyLive || !results.length || results.some((r) => r.verified_by_route !== "opencerts"))) msg = "Upload your latest report card or results slip first.";
    else if (!age) msg = "Tell us how old you are.";
    else if (age === "13-17" && !profile.guardian_consent) msg = "Your parent or guardian has to open the link and agree first.";
    if (msg) { checkErr.textContent = msg; checkErr.hidden = false; return; }
    const btn = $("[data-submit-check]", check);
    btn.disabled = true; btn.textContent = "Sending…";
    const { error } = await supabase.from("tutor_profiles").update({ status: "pending" }).eq("id", user.id);
    const r = error ? {} : await readProfile();
    btn.disabled = false; btn.textContent = "Send for checking";
    if (error || r.error) { checkErr.textContent = explain(error || r.error); checkErr.hidden = false; return; }
    profile = r.data;
    renderCheck();
    check.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function wireCheck() {
    fileInput.addEventListener("change", () => upload(fileInput.files?.[0]));
    $("[data-age]", check).addEventListener("click", (e) => {
      const c = e.target.closest(".chip"); if (c && editable()) saveAge(c.dataset.value);
    });
    $("[data-guardian-link]", guardian).addEventListener("click", makeLink);
    $("[data-guardian-refresh]", guardian).addEventListener("click", refreshConsent);
    $("[data-copy-link]", guardian).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText($("#g-link").value); b.textContent = "Copied"; }
      catch { $("#g-link").select(); b.textContent = "Press Ctrl+C to copy"; }
      setTimeout(() => { b.textContent = "Copy link"; }, 2000);
    });
    $("[data-submit-check]", check).addEventListener("click", submitCheck);
    resultsList.addEventListener("change", (e) => {
      const row = e.target.closest(".result[data-subject]"); if (!row) return;
      if (e.target.matches("[data-exam]")) { draftExam[row.dataset.subject] = e.target.value; renderResults(); $(`[data-subject="${CSS.escape(row.dataset.subject)}"] [data-grade]`, resultsList)?.focus(); return; }
      if (e.target.matches("[data-grade]")) saveResult(row);
    });
    $("[data-opencert]", check).addEventListener("change", (e) => { uploadOpenCert(e.target.files?.[0]); e.target.value = ""; });
    $(".files", check).addEventListener("click", async (e) => {
      const open = e.target.closest("[data-open]"), drop = e.target.closest("[data-drop]");
      if (open) {
        const win = window.open("", "_blank");
        const { data } = await supabase.storage.from("report-cards").createSignedUrl(`${user.id}/${open.dataset.open}`, 120);
        if (data?.signedUrl && win) win.location = data.signedUrl; else win?.close();
      }
      if (drop) {
        const { error } = await supabase.storage.from("report-cards").remove([`${user.id}/${drop.dataset.drop}`]);
        if (error) { checkErr.textContent = explain(error); checkErr.hidden = false; return; }
        await loadFiles(); renderCheck();
      }
    });
  }

  return { load };
})();
