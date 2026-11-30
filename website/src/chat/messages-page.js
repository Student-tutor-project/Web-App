// Messages: the in-app chat for both tracks. People can only open chats the database created for
// them (a booked lesson, or a community centre accepting them as a volunteer), and every message
// goes through chat_send, which blocks contact details. ?demo runs on sample data with no account.
import "../style.css";
import "./chat.css";
import "../daylight.css";
import { supabase } from "../supabase.js";
import { contactProblem } from "./contact-filter.js";
import { demoChats } from "./chat-demo.js";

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
const TRACK = { lesson: "Lesson chat", via_group: "VIA group", via_volunteer: "VIA" };
const ROLE = { parent: "parent", tutor: "tutor", staff: "centre staff", volunteer: "volunteer" };
const SEND_ERRORS = {
  frozen: "Our team has paused this chat while they look into a report.",
  closed: "This chat is read-only now.",
  not_member: "You're no longer in this chat.",
  slow_down: "You're sending messages very fast. Wait a minute, then try again.",
  too_long: "That message is too long. Keep it under 2,000 characters.",
  signed_out: "You've been logged out. Log in again on the booking page.",
};
const POLL_MS = 20000;

const demo = new URLSearchParams(location.search).has("demo");
let me = null, chats = [], open = null, members = new Map(), msgs = [], channel = null, pollTimer = null, reportTarget = null;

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
  listen(id, onNew) {
    return supabase.channel(`chat-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `conversation_id=eq.${id}` }, (p) => onNew(p.new))
      .subscribe();
  },
  stop: (ch) => ch && supabase.removeChannel(ch),
};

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
    listen: () => null,
    stop: () => {},
    me: data.me,
  };
}

// ---- start ----
async function start() {
  if (demo) { me = store.me; $(".bar__who").hidden = false; $(".bar__who").textContent = "Sample chats"; return enter(); }
  if (!supabase) return show("out");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return show("out");
  me = session.user.id;
  const first = (session.user.user_metadata?.full_name || "").split(" ")[0];
  if (first) { $(".bar__who").hidden = false; $(".bar__who").textContent = first; }
  supabase.rpc("is_admin").then(({ data }) => { $(".bar__admin").hidden = !data; });
  enter();
}

async function enter() {
  show("chat");
  await loadList();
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
      ? `<li class="chat__empty">Chat isn't switched on yet. Until then, use the Report a problem link on your booking if you need us.</li>`
      : `<li class="chat__empty">We couldn't load your chats: ${esc(e.message)}. Refresh to try again.</li>`;
    return;
  }
  if (!chats.length) {
    list.innerHTML = `<li class="chat__empty">No chats yet. Book a lesson on the <a href="./book.html">booking page</a> and a chat with your tutor opens here. Volunteers get a chat when a centre accepts them.</li>`;
    return;
  }
  list.innerHTML = chats.map((c) => `<li><button type="button" class="chat__row${c.id === open ? " is-open" : ""}" data-open="${c.id}">
      <span class="chat__row-top"><strong>${esc(c.title)}</strong>${c.last_at ? `<time>${when(c.last_at)}</time>` : ""}</span>
      <span class="chat__row-meta">${esc(TRACK[c.track])}${c.people ? `, with ${esc(c.people)}` : ""}${c.is_open ? "" : c.frozen ? ", paused" : ", read-only"}</span>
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
  $(".thread__title").textContent = c.title;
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
  if (c.track === "lesson" && c.has_minor) parts.push(c.my_role === "tutor" ? "Your guardian can read this chat." : "The tutor is under 18, so their guardian can read this chat.");
  if (c.track !== "lesson") parts.push("Every staff member at the centre can read this chat.");
  parts.push("Our team reads any chat that's reported.");
  return esc(parts.join(" "));
}

function setOpen(c) {
  const closed = !c.is_open;
  form.hidden = closed;
  const note = $(".thread__closed");
  note.hidden = !closed;
  if (closed) note.textContent = c.frozen ? SEND_ERRORS.frozen
    : c.track === "lesson" ? `This chat became read-only${c.closes_at ? ` on ${fLong.format(new Date(c.closes_at))}` : ""}, two weeks after your last lesson. Book another lesson to reopen it.`
    : "This volunteering role has ended, so the chat is read-only.";
  else if (c.closes_at) note.textContent = "";
}

function render(jump = false) {
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  if (!msgs.length) { box.innerHTML = '<li class="thread__wait">No messages yet. Say hello and check the lesson details.</li>'; return; }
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
      if (r.reason === "closed" || r.reason === "frozen") await loadList();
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
$(".thread__report-all").addEventListener("click", () => openReport(null));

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

start();
