// Chat reports: the Student Tutor team reads reported chats (and chats where someone kept trying to
// share contact details), then dismisses the report, hides a message, or freezes the chat.
// Every function checks is_admin() in the database, so this page only decides what to show.
import "../style.css";
import "./chat.css";
import "../daylight.css";
import { supabase } from "../supabase.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (name) => $$("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== name; });
const fWhen = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const REASON = { unsafe: "Feels unsafe", contact: "Asking to talk off the app", rude: "Rude or bullying", spam: "Spam", other: "Something else",
  auto_contact: "Kept trying to share contact details" };
const TRACK = { lesson: "Lesson chat", via_group: "VIA group chat", via_volunteer: "VIA chat" };
const EMPTY = { open: "Nothing waiting. Every report has been reviewed.", actioned: "No reports acted on yet.", dismissed: "No reports dismissed yet." };
const list = $(".rep-list");
let filter = "open", rows = [];

async function start() {
  if (!supabase) return show("out");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return show("out");
  const { data: ok } = await supabase.rpc("is_admin");
  if (!ok) return show("denied");
  show("admin");
  load();
}

async function load() {
  const { data, error } = await supabase.rpc("admin_chat_reports", { p_status: filter });
  if (error) { list.innerHTML = `<li class="admin-empty">${esc(error.message)}</li>`; return; }
  rows = data.sort((a, b) => (b.has_minor - a.has_minor) || (new Date(b.created_at) - new Date(a.created_at)));
  list.innerHTML = rows.length ? rows.map(card).join("") : `<li class="admin-empty">${EMPTY[filter]}</li>`;
}

function card(r) {
  return `<li class="review" data-id="${r.id}">
    <div class="review__who">
      <p class="review__name">${esc(REASON[r.reason] || r.reason)}</p>
      <p class="review__meta">${esc(TRACK[r.track])}: ${esc(r.title)}. Reported by ${esc(r.reporter)}, ${fWhen.format(new Date(r.created_at))}${r.frozen ? ". <strong>Chat frozen.</strong>" : ""}</p>
      <dl class="review__facts">
        <div><dt>People</dt><dd>${esc(r.people)}</dd></div>
        ${r.has_minor ? '<div><dt>Under 18</dt><dd class="review__flag">Yes, someone in this chat is under 18</dd></div>' : ""}
        ${r.message_body ? `<div><dt>Message</dt><dd>"${esc(r.message_body)}" (${esc(r.message_from || "someone")})</dd></div>` : ""}
        ${r.details ? `<div><dt>Their words</dt><dd>${esc(r.details)}</dd></div>` : ""}
        <div><dt>Blocked attempts</dt><dd${r.blocked_count ? ' class="review__flag"' : ""}>${r.blocked_count}</dd></div>
        ${r.outcome ? `<div><dt>Outcome</dt><dd>${esc(r.outcome)}</dd></div>` : ""}
      </dl>
      <button type="button" class="btn btn--quiet btn--small" data-read="${r.conversation_id}">Read the whole chat</button>
      <ol class="thread__msgs rep-thread" data-thread="${r.conversation_id}" hidden></ol>
    </div>
    <div class="review__decide">
      <label class="field__label" for="out-${r.id}">What you did</label>
      <textarea id="out-${r.id}" rows="3" placeholder="For example: warned the parent, removed the tutor, told the guardian">${esc(r.outcome || "")}</textarea>
      <div class="review__acts">
        ${r.status === "open"
          ? `<button type="button" class="btn btn--primary btn--small" data-act="actioned">Acted on it</button>
             <button type="button" class="btn btn--quiet btn--small" data-act="dismissed">Dismiss</button>`
          : '<button type="button" class="btn btn--quiet btn--small" data-act="open">Reopen</button>'}
        <button type="button" class="btn btn--quiet btn--small" data-freeze="${r.frozen ? "0" : "1"}">${r.frozen ? "Unfreeze chat" : "Freeze chat"}</button>
      </div>
      <p class="error" role="alert" hidden></p>
    </div>
  </li>`;
}

async function readThread(conv) {
  const box = $(`[data-thread="${conv}"]`);
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false; box.innerHTML = '<li class="thread__wait">Loading…</li>';
  const { data, error } = await supabase.rpc("admin_chat_thread", { p_conv: conv });
  if (error) { box.innerHTML = `<li class="thread__wait">${esc(error.message)}</li>`; return; }
  box.innerHTML = data.length ? data.map((m) => `<li class="msg${m.kind === "blocked" ? " msg--blocked" : ""}">
      <p class="msg__from">${esc(m.sender || "Someone")}<span>, ${esc(m.role || "")}, ${fWhen.format(new Date(m.at))}</span></p>
      <p class="msg__body">${esc(m.body)}</p>
      <p class="msg__meta">${m.note ? `<span>${esc(m.note)}</span>` : ""}${m.kind === "message"
        ? `<button type="button" class="msg__report" data-hide="${m.id}" data-hidden="${m.note ? 1 : 0}">${m.note ? "Show again" : "Hide from the chat"}</button>` : ""}</p>
    </li>`).join("") : '<li class="thread__wait">No messages.</li>';
}

list.addEventListener("click", async (e) => {
  const li = e.target.closest(".review");
  if (!li) return;
  const r = rows.find((x) => String(x.id) === li.dataset.id);
  const err = $(".error", li);
  const fail = (error) => { err.textContent = `That didn't save: ${error.message}`; err.hidden = false; };
  const read = e.target.closest("[data-read]"), act = e.target.closest("[data-act]"), frz = e.target.closest("[data-freeze]"), hide = e.target.closest("[data-hide]");
  if (read) return readThread(read.dataset.read);
  if (act) {
    const { error } = await supabase.rpc("admin_chat_review", { p_report: r.id, p_status: act.dataset.act, p_outcome: $("textarea", li).value });
    return error ? fail(error) : load();
  }
  if (frz) {
    const { error } = await supabase.rpc("admin_chat_freeze", { p_conv: r.conversation_id, p_frozen: frz.dataset.freeze === "1", p_reason: $("textarea", li).value });
    return error ? fail(error) : load();
  }
  if (hide) {
    const { error } = await supabase.rpc("admin_chat_hide", { p_message: Number(hide.dataset.hide), p_hidden: hide.dataset.hidden !== "1", p_reason: $("textarea", li).value || "Hidden by the team" });
    if (error) return fail(error);
    const box = $(`[data-thread="${r.conversation_id}"]`); box.hidden = true; readThread(r.conversation_id);
  }
});

$$("[data-filter] .chip").forEach((c) => c.addEventListener("click", () => {
  filter = c.dataset.value;
  $$("[data-filter] .chip").forEach((x) => x.setAttribute("aria-checked", String(x === c)));
  load();
}));

start();
