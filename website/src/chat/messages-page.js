// Messages: the in-app chat. Logged-in volunteers can message a centre (always its whole staff
// team), message one person they already know (never an adult with an under-18), or start a
// group. The database enforces all of that; this page only offers what it allows. Every message
// goes through chat_send, which blocks contact details. ?demo runs on sample data with no account.
import "../style.css";
import "./chat.css";
import { supabase } from "../supabase.js";
import { contactProblem } from "./contact-filter.js";
import { demoChats } from "./chat-demo.js";
import { savePendingJoin, pendingJoin, clearPendingJoin } from "./pending-join.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
const fTime = new Intl.DateTimeFormat("en-SG", { hour: "numeric", minute: "2-digit" });
const fDay = new Intl.DateTimeFormat("en-SG", { weekday: "short", day: "numeric", month: "short" });
const fLong = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "long" });
const when = (iso) => {
  const d = new Date(iso), today = new Date();
  return d.toDateString() === today.toDateString() ? fTime.format(d) : fDay.format(d);
};
const TRACK = { via_group: "VIA group", via_volunteer: "VIA", centre: "Centre", direct: "One-to-one", group: "Group" };
const titleOf = (c) => c.title || c.people || "Chat";
const ROLE = { tutor: "volunteer", staff: "centre staff", volunteer: "volunteer" };
const SEND_ERRORS = {
  frozen: "Our team has paused this chat while they look into a report.",
  closed: "This chat is read-only now.",
  not_member: "You're no longer in this chat.",
  slow_down: "You're sending messages very fast. Wait a minute, then try again.",
  too_long: "That message is too long. Keep it under 2,000 characters.",
  signed_out: "You've been logged out. Log in again on the volunteer page.",
  unsafe_pair: "This chat is paused: an adult and an under-18 can't chat one-to-one. Add more people or message the centre instead.",
};
const POLL_MS = 20000;

const demo = new URLSearchParams(location.search).has("demo");
const joinCode = new URLSearchParams(location.search).get("join");
let me = null, chats = [], open = null, members = new Map(), msgs = [], channel = null, pollTimer = null, reportTarget = null;

const alertList = (t) => list.insertAdjacentHTML("afterbegin", `<li class="chat__empty error" role="alert">${esc(t)}</li>`);
const list = $(".chat__list"), thread = $(".thread"), box = $(".thread__msgs"), form = $(".compose"), text = $("#compose-text"), warn = $(".compose__warn");

// ---- data: one small store so demo and database share the page code ----
const store = demo ? demoStore() : {
  async chats() {
    const { data, error } = await supabase.rpc("chat_my_conversations");
    if (error) throw error;
    return data;
  },
  async thread(id) {
    const [m, x] = await Promise.all([
      supabase.from("chat_members").select("user_id, role, display_name, is_minor, left_at").eq("conversation_id", id),
      supabase.from("chat_messages").select("id, sender_id, body, created_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(300),
    ]);
    if (m.error || x.error) throw m.error || x.error;
    return { members: m.data, messages: x.data.reverse() };
  },
  async send(id, body) {
    const { data, error } = await supabase.rpc("chat_send", { p_conv: id, p_body: body });
    if (error) throw error;
    return data;
  },
  read: (id) => supabase.rpc("chat_mark_read", { p_conv: id }),
  async report(conv, message, reason, details) {
    const { error } = await supabase.rpc("chat_report", { p_conv: conv, p_message: message, p_reason: reason, p_details: details });
    if (error) throw error;
  },
  async contacts() { return rpc("chat_contacts"); },
  startCentre: (org, student = null) => rpc("chat_start_centre", { p_org: org, p_student: student }),
  startDirect: (user) => rpc("chat_start_direct", { p_user: user }),
  createGroup: (name, members, org) => rpc("chat_create_group", { p_name: name, p_members: members, p_org: org || null }),
  groupAdd: (conv, members) => rpc("chat_group_add", { p_conv: conv, p_members: members }),
  leave: (conv) => rpc("chat_group_leave", { p_conv: conv }),
  invite: (conv, fresh = false) => rpc("chat_group_invite", { p_conv: conv, p_new: fresh }),
  inviteOff: (conv) => rpc("chat_group_invite_off", { p_conv: conv }),
  join: (code) => rpc("chat_join_group", { p_code: code }),
  listen(id, onNew) {
    return supabase.channel(`chat-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${id}` }, (p) => onNew(p.new))
      .subscribe();
  },
  stop: (ch) => ch && supabase.removeChannel(ch),
};

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

function demoStore() {
  const data = demoChats();
  return {
    chats: async () => data.chats.map((c) => {
      const last = data.messages[c.id].at(-1);
      return { ...c, last_body: last?.body, last_at: last?.created_at, unread: c.unread || 0 };
    }),
    thread: async (id) => ({ members: data.members[id], messages: data.messages[id] }),
    async send(id, body) {
      const kind = contactProblem(body)?.kind;
      if (kind) return { ok: false, reason: "contact", kind };
      data.messages[id].push({ id: Date.now(), sender_id: data.me, body, created_at: new Date().toISOString() });
      return { ok: true };
    },
    read: async (id) => { data.chats.find((c) => c.id === id).unread = 0; },
    report: async () => {},
    contacts: async () => data.contacts,
    async startCentre(org) {
      const centre = data.contacts.centres.find((x) => x.org_id === org);
      return demoNew("centre", `Wei Ling and ${centre.name}`, "Ms Rahman, Mr Koh", true, org);
    },
    async startDirect(user) {
      const p = data.contacts.people.find((x) => x.user_id === user);
      if (!p.can_direct) throw new Error("One-to-one chats between an adult and an under-18 aren't allowed. Use a group chat, or message the centre.");
      return demoNew("direct", "", p.name, true);
    },
    async createGroup(name, members, org) {
      if (members.length < 2) throw new Error("A group needs at least 3 people. For two people, start a one-to-one chat instead.");
      const names = members.map((u) => data.contacts.people.find((x) => x.user_id === u).name);
      if (org) names.unshift("Ms Rahman", "Mr Koh");
      return demoNew("group", name, names.join(", "), true, org);
    },
    groupAdd: async () => {},
    async leave(id) { data.chats = data.chats.filter((c) => c.id !== id); },
    invite: async (id, fresh) => ({ code: fresh ? "MPQR-7XKD" : "HB4T-9WNE" }),
    inviteOff: async () => {},
    join: async () => demoNew("group", "Sec 3 Maths volunteers", "Arjun, Sofia, Daniel", true),
    listen: () => null,
    stop: () => {},
    me: data.me,
  };
  function demoNew(track, title, people, minor, org = null) {
    const id = `${track}-${data.chats.length + 1}`;
    data.chats.unshift({ id, track, title, people, my_role: "volunteer", is_open: true, frozen: false, closes_at: null, unread: 0, has_minor: minor, unsafe: false, org_id: org });
    data.members[id] = [{ user_id: data.me, role: "volunteer", display_name: "Wei Ling", is_minor: true }];
    data.messages[id] = [];
    return id;
  }
}

// ---- start ----
async function start() {
  if (demo) { me = store.me; $(".bar__who").hidden = false; $(".bar__who").textContent = "Sample chats"; return enter(); }
  const { data: { session } } = supabase ? await supabase.auth.getSession() : { data: {} };
  if (!session) {
    if (joinCode || pendingJoin()) {   // keep the invite through sign-up, email confirmation and volunteer details
      if (joinCode) savePendingJoin(joinCode);
      $(".gate h1, [data-view=out] h1").textContent = "You're invited to a group chat";
      $(".gate__text").textContent = "Sign up or log in, add your volunteer details, and you'll go straight into the group.";
      $(".gate__go").textContent = "Sign up or log in";
    }
    return show("out");
  }
  me = session.user.id;
  const first = (session.user.user_metadata?.full_name || "").split(" ")[0];
  if (first) { $(".bar__who").hidden = false; $(".bar__who").textContent = first; }
  supabase.rpc("is_admin").then(({ data }) => { $(".bar__admin").hidden = !data; });
  enter();
}

async function enter() {
  show("chat");
  $(".chat__new").hidden = false;
  await loadList();
  const code = joinCode || (demo ? null : pendingJoin());
  if (code) {
    history.replaceState(null, "", location.pathname + (demo ? "?demo" : ""));
    try {
      const id = await store.join(code);
      clearPendingJoin();
      if (id) { await loadList(); return openChat(id); }
      alertList("That invite code doesn't work. It may be wrong, expired or turned off. Ask the group for a new one.");
    } catch (e) {
      if (/volunteer profile/i.test(e.message)) {   // new account: details first, then back here to join
        savePendingJoin(code);
        location.href = "./profile.html";
        return;
      }
      clearPendingJoin();
      alertList(e.message);
    }
  }
  const want = new URLSearchParams(location.search).get("c");
  if (want && chats.some((c) => c.id === want)) openChat(want);
  else if (matchMedia("(min-width: 900px)").matches && chats[0]) openChat(chats[0].id);
  setInterval(() => { if (!document.hidden) loadList(); }, POLL_MS * 1.5);
}

async function loadList() {
  try { chats = await store.chats(); }
  catch (e) {
    // before the chat database change is run, the functions don't exist yet (PostgREST PGRST202)
    list.innerHTML = e?.code === "PGRST202"
      ? `<li class="chat__empty">Chat isn't switched on yet. Until then, use the Report a problem link below if you need us.</li>`
      : `<li class="chat__empty">We couldn't load your chats: ${esc(e.message)}. Refresh to try again.</li>`;
    return;
  }
  if (!chats.length) {
    list.innerHTML = `<li class="chat__empty">No chats yet. Use New chat to message a community centre. When a centre accepts you as a volunteer, a chat with its staff opens here too.</li>`;
    return;
  }
  list.innerHTML = chats.map((c) => `<li><button type="button" class="chat__row${c.id === open ? " is-open" : ""}" data-open="${c.id}">
      <span class="chat__row-top"><strong>${esc(titleOf(c))}</strong>${c.last_at ? `<time>${when(c.last_at)}</time>` : ""}</span>
      <span class="chat__row-meta">${esc(TRACK[c.track])}${c.people ? `, with ${esc(c.people)}` : ""}${c.is_open ? "" : c.frozen || c.unsafe ? ", paused" : ", read-only"}</span>
      <span class="chat__row-last">${c.last_body ? esc(c.last_body) : "No messages yet"}</span>
      ${c.unread ? `<span class="chat__unread" aria-label="${c.unread} unread">${c.unread}</span>` : ""}
    </button></li>`).join("");
}

list.addEventListener("click", (e) => { const b = e.target.closest("[data-open]"); if (b) openChat(b.dataset.open); });

async function openChat(id) {
  open = id;
  const c = chats.find((x) => x.id === id);
  store.stop(channel); channel = null; clearInterval(pollTimer);
  $(".chat").classList.add("is-reading");
  thread.hidden = false; $(".thread__none").hidden = true;
  $$(".chat__row").forEach((r) => r.classList.toggle("is-open", r.dataset.open === id));
  $(".thread__title").textContent = titleOf(c);
  const inGroup = c.track === "group" && c.my_role === "volunteer";
  $(".thread__add").hidden = !(inGroup && c.is_open);
  $(".thread__invite").hidden = !(inGroup && c.is_open);
  $(".thread__leave").hidden = !inGroup;
  $(".thread__people").textContent = c.people ? `With ${c.people}` : "";
  box.innerHTML = '<li class="thread__wait">Loading…</li>';
  try {
    const t = await store.thread(id);
    members = new Map(t.members.map((m) => [m.user_id, m]));
    msgs = t.messages;
  } catch (e) { box.innerHTML = `<li class="thread__wait">We couldn't load this chat: ${esc(e.message)}.</li>`; return; }
  $(".thread__safe").innerHTML = safetyLine(c);
  setOpen(c);
  render(true);
  store.read(id);
  channel = store.listen(id, (m) => { if (!msgs.some((x) => x.id === m.id)) { msgs.push(m); render(); store.read(id); } });
  pollTimer = setInterval(refresh, POLL_MS);   // in case the live connection drops
  if (matchMedia("(min-width: 900px)").matches) text.focus({ preventScroll: true });
}

async function refresh() {
  if (!open || document.hidden) return;
  try {
    const t = await store.thread(open);
    if (t.messages.length !== msgs.length || t.messages.at(-1)?.id !== msgs.at(-1)?.id) { msgs = t.messages; render(); store.read(open); }
  } catch { /* the next poll tries again */ }
}

function safetyLine(c) {
  const parts = ["Chats stay on Student Tutor. Phone numbers, links and other apps are blocked."];
  if (c.track === "centre" || c.track.startsWith("via_") || (c.track === "group" && c.org_id)) parts.push("Every staff member at the centre can read this chat.");
  if (c.track === "direct") parts.push("Only the two of you are in this chat.");
  parts.push(c.has_minor ? "There's an under-18 here, so our safety team can check this chat at any time." : "Our team reads any chat that's reported.");
  return esc(parts.join(" "));
}

function setOpen(c) {
  const closed = !c.is_open;
  form.hidden = closed;
  const note = $(".thread__closed");
  note.hidden = !closed;
  if (closed) note.textContent = c.frozen ? SEND_ERRORS.frozen
    : c.unsafe ? SEND_ERRORS.unsafe_pair
    : c.track.startsWith("via_") ? "This volunteering role has ended, so the chat is read-only."
    : "This chat is read-only.";
  else if (c.closes_at) note.textContent = "";
}

function render(jump = false) {
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  if (!msgs.length) { box.innerHTML = '<li class="thread__wait">No messages yet. Say hello and check the session details.</li>'; return; }
  let lastDay = "";
  box.innerHTML = msgs.map((m) => {
    const who = members.get(m.sender_id), mine = m.sender_id === me;
    const day = new Date(m.created_at).toDateString();
    const sep = day !== lastDay ? `<li class="msg__day">${fDay.format(new Date(m.created_at))}</li>` : "";
    lastDay = day;
    return `${sep}<li class="msg${mine ? " msg--mine" : ""}${who?.role === "staff" ? " msg--staff" : ""}">
      <p class="msg__from">${mine ? "You" : esc(who?.display_name || "Someone")}${who && !mine ? `<span>, ${ROLE[who.role]}</span>` : ""}</p>
      <p class="msg__body">${esc(m.body)}</p>
      <p class="msg__meta"><time datetime="${m.created_at}">${fTime.format(new Date(m.created_at))}</time>${mine ? "" : `<button type="button" class="msg__report" data-report="${m.id}">Report</button>`}</p>
    </li>`;
  }).join("");
  if (jump || nearBottom) box.scrollTop = box.scrollHeight;
}

// ---- sending ----
const checkDraft = () => {
  const p = contactProblem(text.value);
  warn.hidden = !p; warn.textContent = p ? p.message : "";
  return p;
};
text.addEventListener("input", checkDraft);
text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = text.value.trim();
  if (!body || !open) return;
  if (checkDraft()) { text.focus(); return; }
  const btn = $("button", form);
  btn.disabled = true;
  try {
    const r = await store.send(open, body);
    if (!r.ok) {
      warn.textContent = r.reason === "contact" ? (contactProblem(body)?.message || "That looks like contact details, which can't be shared in chat.") : (SEND_ERRORS[r.reason] || "That message didn't send. Try again.");
      warn.hidden = false;
      if (r.reason === "closed" || r.reason === "frozen" || r.reason === "unsafe_pair") await loadList();
      return;
    }
    text.value = ""; warn.hidden = true;
    await refresh(); if (demo) { const t = await store.thread(open); msgs = t.messages; render(true); }
    loadList();
  } catch (err) {
    warn.textContent = /fetch|network/i.test(err.message) ? "We couldn't reach the server. Check your connection and try again." : `That didn't send: ${err.message}`;
    warn.hidden = false;
  } finally { btn.disabled = false; text.focus({ preventScroll: true }); }
});

$(".thread__back").addEventListener("click", () => {
  $(".chat").classList.remove("is-reading"); thread.hidden = true; $(".thread__none").hidden = false;
  store.stop(channel); channel = null; clearInterval(pollTimer); open = null; loadList();
});

// ---- reporting ----
const dlg = $("#report"), rForm = $(".report__form");
box.addEventListener("click", (e) => { const b = e.target.closest("[data-report]"); if (b) openReport(Number(b.dataset.report)); });
$(".lesson__report").addEventListener("click", () => openReport(null));

function openReport(messageId) {
  reportTarget = messageId;
  const m = msgs.find((x) => x.id === messageId);
  const q = $(".report__quote", dlg);
  q.hidden = !m; q.textContent = m ? `"${m.body}"` : "";
  $("h2", dlg).textContent = m ? "Report this message" : "Report this chat";
  $$("[role=radio]", dlg).forEach((c) => c.setAttribute("aria-checked", "false"));
  $("#report-more").value = ""; $(".error", dlg).hidden = true;
  $(".view__actions", dlg).hidden = false;
  dlg.showModal();
}
$$("[role=radio]", dlg).forEach((c) => c.addEventListener("click", () => $$("[role=radio]", dlg).forEach((x) => x.setAttribute("aria-checked", String(x === c)))));

rForm.addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "send") return;   // Cancel closes the dialog
  e.preventDefault();
  const reason = $("[role=radio][aria-checked=true]", dlg)?.dataset.value;
  const err = $(".error", dlg);
  if (!reason) { err.textContent = "Choose what's wrong."; err.hidden = false; return; }
  try {
    await store.report(open, reportTarget, reason, $("#report-more").value);
    dlg.close();
    const st = $(".thread__status");
    st.textContent = "Thanks. Our team will read this chat and act on it. You can keep chatting, or stop replying.";
    st.hidden = false;
    setTimeout(() => { st.hidden = true; }, 10000);
  } catch (x) { err.textContent = `That didn't send: ${x.message}`; err.hidden = false; }
});

// ---- new chats: a centre, one person, or a group ----
const nDlg = $("#newchat"), nForm = $("form", nDlg), nErr = $(".error", nDlg);
let contacts = null, nTab = "centre", picking = null;   // picking = conversation id when adding people to a group

const nFail = (e) => { nErr.textContent = e?.message || String(e); nErr.hidden = false; };
const item = (attrs, label, note = "", disabled = false) =>
  `<li><button type="button" class="newchat__item" ${attrs}${disabled ? " disabled" : ""}><span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ""}</button></li>`;
const empty = (t) => `<li class="newchat__empty">${esc(t)}</li>`;

function setTab(tab) {
  nTab = tab;
  $$("[data-tab]", nDlg).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.tab === tab)));
  $$("[data-pane]", nDlg).forEach((p) => { p.hidden = p.dataset.pane !== tab; });
  $(".newchat__go", nDlg).hidden = tab !== "group";
  nErr.hidden = true;
}
$$("[data-tab]", nDlg).forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));

async function openNew(addTo = null) {
  picking = addTo;
  nErr.hidden = true;
  $(".newchat__tabs", nDlg).hidden = !!addTo;
  $("h2", nDlg).textContent = addTo ? "Add people" : "New chat";
  $(".newchat__go", nDlg).textContent = addTo ? "Add" : "Start group";
  $("#group-name").closest(".field").hidden = !!addTo;
  $("#group-centre").closest(".field").hidden = !!addTo;
  $(".newchat__join", nDlg).hidden = !!addTo;
  nDlg.showModal();
  try { contacts = await store.contacts(); } catch (e) { return nFail(e); }
  if (!contacts.ready) {
    $$("[data-pane]", nDlg).forEach((p) => { p.hidden = true; });
    $(".newchat__tabs", nDlg).hidden = true;
    return nFail(new Error("Fill in your volunteer profile on the volunteer page first, then come back."));
  }
  fillNew();
  setTab(addTo ? "group" : contacts.staff ? "centre" : nTab);
}
$(".chat__new").addEventListener("click", () => openNew());
$(".thread__add").addEventListener("click", () => openNew(open));

function fillNew() {
  const { centres = [], people = [], my_volunteers = [], staff } = contacts;
  const tabCentre = $("[data-tab=centre]", nDlg);
  tabCentre.textContent = staff ? "A volunteer" : "A centre";
  $(".newchat__centre-hint", nDlg).textContent = staff
    ? "Volunteers who applied to your centre. Your whole staff team will be in the chat."
    : "You'll chat with the centre's whole staff team, not one person.";
  $("[data-list=centres]", nDlg).innerHTML = staff
    ? (my_volunteers.length ? my_volunteers.map((v) => item(`data-vol="${esc(v.user_id)}" data-org="${esc(v.org_id)}"`, v.name)).join("") : empty("No volunteers have applied to your centre yet."))
    : (centres.length ? centres.map((o) => item(`data-org="${esc(o.org_id)}"`, o.name, o.area)).join("") : empty("No centres are taking messages yet."));
  $("[data-list=people]", nDlg).innerHTML = people.length
    ? people.map((p) => item(`data-user="${esc(p.user_id)}"`, p.name, p.can_direct ? (p.centre ? `Staff, ${p.centre}` : "") : "Use a group or the centre chat", !p.can_direct)).join("")
    : empty("Nobody yet. Join a VIA group or a chat first, then the people in it show up here.");
  const vols = people.filter((p) => p.kind === "volunteer");
  $("[data-list=pick]", nDlg).innerHTML = vols.length
    ? vols.map((p) => `<li><label class="newchat__item"><span>${esc(p.name)}</span><input type="checkbox" value="${esc(p.user_id)}" /></label></li>`).join("")
    : empty("Nobody to add yet. Join a VIA group or a chat first.");
  // a group can include a centre you already message or applied to; the database checks
  const mine = new Map(chats.filter((c) => c.org_id).map((c) => [c.org_id, centres.find((o) => o.org_id === c.org_id)?.name]));
  $("#group-centre").innerHTML = `<option value="">No centre</option>` +
    [...mine].filter(([, n]) => n).map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join("");
  $("[data-tab=direct]", nDlg).hidden = false;
  $("[data-tab=group]", nDlg).hidden = staff;
}

async function startAndOpen(fn) {
  nErr.hidden = true;
  try {
    const id = await fn();
    nDlg.close();
    await loadList();
    if (id) openChat(id);
  } catch (e) { nFail(e); }
}

nDlg.addEventListener("click", (e) => {
  const b = e.target.closest("button.newchat__item");
  if (!b || b.disabled) return;
  if (b.dataset.vol) startAndOpen(() => store.startCentre(b.dataset.org, b.dataset.vol));
  else if (b.dataset.org) startAndOpen(() => store.startCentre(b.dataset.org));
  else if (b.dataset.user) startAndOpen(() => store.startDirect(b.dataset.user));
});

nForm.addEventListener("submit", (e) => {
  if (e.submitter?.value !== "go") return;   // Close
  e.preventDefault();
  const ids = $$("[data-list=pick] input:checked", nDlg).map((i) => i.value);
  if (picking) {
    if (!ids.length) return nFail(new Error("Choose who to add."));
    const conv = picking;
    return startAndOpen(async () => { await store.groupAdd(conv, ids); return conv; });
  }
  const name = $("#group-name").value.trim();
  if (name.length < 2) return nFail(new Error("Give the group a name."));
  if (ids.length < 2) return nFail(new Error("Choose at least 2 people. For two people, start a one-to-one chat instead."));
  startAndOpen(() => store.createGroup(name, ids, $("#group-centre").value));
});

$(".newchat__joinbtn", nDlg).addEventListener("click", () => {
  const code = $("#join-code").value.trim();
  if (!code) return nFail(new Error("Type the invite code."));
  startAndOpen(async () => {
    const id = await store.join(code);
    if (!id) throw new Error("That code doesn't work. It may be wrong, expired or turned off. Ask the group for a new one.");
    return id;
  });
});

// ---- invites: a code and link any volunteer in a group can share ----
const iDlg = $("#invite"), iErr = $(".error", iDlg);
let inviteUrl = "";
async function showInvite(fresh = false) {
  iErr.hidden = true;
  try {
    const r = await store.invite(open, fresh);
    inviteUrl = `${location.origin}${location.pathname}?join=${encodeURIComponent(r.code)}`;
    $(".invite__code", iDlg).textContent = r.code;
    $(".invite__link", iDlg).textContent = inviteUrl;
    $$(".invite__copy, .invite__new, .invite__off", iDlg).forEach((b) => { b.hidden = false; });
  } catch (e) { iErr.textContent = e.message; iErr.hidden = false; }
}
$(".thread__invite").addEventListener("click", () => {
  $(".invite__code", iDlg).textContent = "…"; $(".invite__link", iDlg).textContent = "";
  iDlg.showModal(); showInvite();
});
$(".invite__new", iDlg).addEventListener("click", () => showInvite(true));
$(".invite__off", iDlg).addEventListener("click", async () => {
  try {
    await store.inviteOff(open);
    $(".invite__code", iDlg).textContent = "Invite turned off";
    $(".invite__link", iDlg).textContent = "The old link and code no longer work. Press New code to invite people again.";
    $(".invite__copy", iDlg).hidden = true; $(".invite__off", iDlg).hidden = true;
    inviteUrl = "";
  } catch (e) { iErr.textContent = e.message; iErr.hidden = false; }
});
$(".invite__copy", iDlg).addEventListener("click", async (e) => {
  if (!inviteUrl) return;
  try { await navigator.clipboard.writeText(inviteUrl); e.target.textContent = "Copied"; setTimeout(() => { e.target.textContent = "Copy link"; }, 2000); }
  catch { iErr.textContent = "Couldn't copy. Select the link above and copy it."; iErr.hidden = false; }
});

$(".thread__leave").addEventListener("click", async () => {
  if (!open) return;
  const st = $(".thread__status");
  try {
    await store.leave(open);
    st.textContent = "You've left this group. You can still read what was said while you were in it.";
    st.hidden = false;
    await loadList();
    const c = chats.find((x) => x.id === open);
    if (c) { setOpen(c); $(".thread__add").hidden = true; $(".thread__leave").hidden = true; $(".thread__invite").hidden = true; }
    else $(".thread__back").click();
  } catch (e) { st.textContent = e.message; st.hidden = false; }
});

start();
