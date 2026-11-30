// A guardian reads their under-18 child's chats, read-only, with the consent link's token.
// guardian_chat_view only answers for the newest agreed guardian request, so a new request
// retires old links. ?demo shows sample chats.
import "../style.css";
import "./chat.css";
import "../daylight.css";
import { supabase } from "../supabase.js";
import { demoChats } from "./chat-demo.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => document.querySelectorAll("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
const fWhen = new Intl.DateTimeFormat("en-SG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const ROLE = { parent: "parent", tutor: "tutor", staff: "centre staff", volunteer: "volunteer" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const params = new URLSearchParams(location.search);

function fromDemo() {
  const d = demoChats();
  const name = (c, id) => d.members[c.id].find((m) => m.user_id === id);
  return { tutor: "Wei Ling", chats: d.chats.map((c) => ({
    ...c, people: d.members[c.id].map((m) => ({ name: m.display_name, role: m.role })),
    messages: d.messages[c.id].map((m) => ({ from: name(c, m.sender_id).display_name, role: name(c, m.sender_id).role, body: m.body, at: m.created_at })),
  })) };
}

async function start() {
  let data;
  if (params.has("demo")) data = fromDemo();
  else {
    const token = params.get("t") || "";
    if (!supabase || !UUID.test(token)) return show("gone");
    const r = await supabase.rpc("guardian_chat_view", { p_token: token });
    if (r.error || !r.data) return show("gone");
    data = r.data;
  }
  document.querySelectorAll("[data-tutor]").forEach((el) => { el.textContent = data.tutor || "Your child"; });
  const wrap = $(".gview__chats");
  wrap.innerHTML = data.chats.length ? data.chats.map((c) => `<article class="thread">
      <div class="thread__top"><div class="thread__who"><h2 class="thread__title">${esc(c.title)}</h2>
        <p class="thread__people">${c.people.map((p) => `${esc(p.name)} (${ROLE[p.role]})`).join(", ")}${c.frozen ? ". Paused by our team." : ""}</p></div></div>
      <ol class="thread__msgs">${c.messages.length ? c.messages.map((m) => `<li class="msg${m.role === "tutor" || m.role === "volunteer" && m.from === data.tutor ? " msg--mine" : ""}${m.role === "staff" ? " msg--staff" : ""}">
          <p class="msg__from">${esc(m.from)}<span>, ${ROLE[m.role] || ""}</span></p>
          <p class="msg__body">${esc(m.body)}</p>
          <p class="msg__meta"><time datetime="${m.at}">${fWhen.format(new Date(m.at))}</time></p></li>`).join("")
        : '<li class="thread__wait">No messages yet.</li>'}</ol>
    </article>`).join("")
    : `<p class="view__wait">${esc(data.tutor || "Your child")} isn't in any chats yet. A chat opens when a parent books a lesson with them.</p>`;
  show("chats");
}

start();
