// Log in / Sign up panel, backed by Supabase Auth (email and password).
// Sign-up stores the name and role in the user's metadata. Student volunteers keep the label "tutor"
// (the original role name, so older accounts still work); centre staff sign up on centre.html as "centre".
// The role is only a label for messages: centre access comes from org_members, never from metadata.
import { supabase } from "./supabase.js";

const ERRORS = [
  [/invalid login credentials/i, "That email and password don't match. Check them, or create an account."],
  [/email not confirmed/i, "Confirm your email first: open the link we sent you, then log in."],
  [/already registered|already been registered|already exists/i, "There's already an account with this email. Log in instead."],
  [/rate limit|too many/i, "Too many tries in a short time. Wait a minute, then try again."],
  [/not authorized|address .* invalid|invalid email/i, "We can't send email to that address. Check it, or use another one."],
  [/different from the old|same password/i, "That's your current password. Choose a different one."],
  [/password/i, "Use a stronger password: at least 8 characters, mixing letters and numbers."],
  [/fetch|network/i, "We couldn't reach the server. Check your connection and try again."],
];
const explain = (e) => (ERRORS.find(([re]) => re.test(e?.message || "")) || [null, `Something went wrong: ${e?.message || "unknown error"}. Try again.`])[1];

export function initAccount({ lenis } = {}) {
  const dlg = document.getElementById("account");
  if (!dlg || typeof dlg.showModal !== "function") return;
  const form = dlg.querySelector(".account__form");
  const done = dlg.querySelector(".account__done");
  const title = dlg.querySelector("#account-h");
  const submit = dlg.querySelector(".account__submit");
  const sw = dlg.querySelector(".account__switch");
  const err = dlg.querySelector(".error");
  const pass = dlg.querySelector("#acc-pass");
  const loginBtn = document.querySelector(".bar__login");
  const roleChips = dlg.querySelectorAll("[data-name=role] .chip");
  const DEFAULT_ROLE = roleChips[0]?.dataset.value || "tutor";   // only centre.html has role chips
  let mode = "login", role = DEFAULT_ROLE, opener = null, user = null, pendingEmail = "";

  // ---- signed-in state: the bar offers Log out, and the bar buttons skip sign-up ----
  function setUser(u) {
    user = u;
    loginBtn.textContent = u ? "Log out" : "Log in";
    loginBtn.dataset.account = u ? "logout" : "login";
    document.body.classList.toggle("signed-in", !!u);
    document.body.classList.toggle("is-tutor", u?.user_metadata?.role !== "centre" && !!u);   // is-tutor = a student volunteer
  }
  supabase?.auth.getSession().then(({ data }) => setUser(data.session?.user || null));
  supabase?.auth.onAuthStateChange((event, session) => {
    setUser(session?.user || null);
    if (event === "PASSWORD_RECOVERY") setTimeout(() => open("reset"), 0);   // came back from the reset email
  });

  // modes: login, signup, reset (set a new password after opening the emailed reset link)
  const emailField = dlg.querySelector("#acc-email").closest(".field");
  const tabs = dlg.querySelector(".account__tabs");
  function setMode(m) {
    mode = m;
    const signup = m === "signup", reset = m === "reset";
    title.textContent = signup ? "Create an account" : reset ? "Choose a new password" : "Log in";
    submit.textContent = signup ? "Create account" : reset ? "Save new password" : "Log in";
    pass.autocomplete = signup || reset ? "new-password" : "current-password";
    dlg.querySelectorAll("[data-only=signup]").forEach((el) => { el.hidden = !signup && !(reset && el.classList.contains("field__hint")); });
    emailField.hidden = reset;
    tabs.hidden = reset;
    dlg.querySelectorAll("[role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === m)));
    sw.innerHTML = signup
      ? 'Already have an account? <button type="button" data-mode="login">Log in</button><br><span class="account__hint">Running a centre? <a href="./centres.html">Start here</a>: centre staff don\'t sign up as volunteers.</span>'
      : reset ? ""
      : 'New to Student Tutor? <button type="button" data-mode="signup">Create an account</button><br><button type="button" data-forgot>Forgot your password?</button>';
    err.hidden = true;
  }
  // "Forgot your password?": email a reset link that comes back to the site
  async function sendReset(link) {
    const email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      err.textContent = "Type your email above first, then tap Forgot your password again.";
      err.hidden = false;
      form.email.focus();
      return;
    }
    if (!supabase) return;
    link.disabled = true;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: new URL(document.body.hasAttribute("data-account-stay") ? location.pathname : "./volunteer.html", location.href).href });
    link.disabled = false;
    if (error) { err.textContent = explain(error); err.hidden = false; return; }
    showDone("Check your email", `If there's an account for ${email}, we've sent it a link. Open it to choose a new password.`, null);
  }
  async function resendConfirm(btn) {
    if (!supabase || !pendingEmail) return;
    btn.disabled = true;
    const { error } = await supabase.auth.resend({ type: "signup", email: pendingEmail, options: { emailRedirectTo: location.origin + location.pathname } });
    btn.disabled = false;
    done.querySelector(".account__done-text").textContent = error
      ? explain(error)
      : `Sent again to ${pendingEmail}. Check your spam or junk folder too; it can take a minute.`;
  }
  function setRole(r) {
    role = r;
    dlg.querySelectorAll("[data-name=role] .chip").forEach((c) => c.setAttribute("aria-checked", String(c.dataset.value === r)));
  }

  function open(m, from) {
    opener = from || document.activeElement;
    form.hidden = false;
    done.hidden = true;
    setMode(m);
    setRole(from?.dataset.role || DEFAULT_ROLE);
    lenis?.stop();
    dlg.showModal();
    dlg.querySelector(mode === "signup" ? "#acc-name" : mode === "reset" ? "#acc-pass" : "#acc-email").focus();
  }
  function close() { dlg.close(); }
  dlg.addEventListener("close", () => { lenis?.start(); opener?.focus?.(); });

  // after signing in or up, volunteers go on to the volunteer page; pages with their own
  // signed-in view (volunteer, profile, centre) set data-account-stay on <body>
  const stay = document.body.hasAttribute("data-account-stay");
  const goNext = () => { if (!stay) location.href = "./volunteer.html"; };

  function showDone(heading, text, waiting) {
    form.hidden = true;
    done.hidden = false;
    done.querySelector(".account__done-h").textContent = heading;
    done.querySelector(".account__done-text").textContent = text;
    const go = done.querySelector("[data-goto-book]");
    go.hidden = waiting === null;                              // still waiting on the email link
    done.querySelector("[data-resend]")?.remove();
    if (waiting === null && pendingEmail) {                    // "didn't get it?": send the confirmation again
      const r = document.createElement("button");
      r.type = "button"; r.className = "btn btn--quiet"; r.dataset.resend = ""; r.textContent = "Send the email again";
      done.querySelector(".account__done-actions").prepend(r);
    }
    go.textContent = stay ? "Continue" : "Find a volunteering role";
    done.focus();
  }

  document.querySelectorAll("[data-account]").forEach((b) => b.addEventListener("click", async () => {
    const what = b.dataset.account;
    if (what === "logout") { await supabase?.auth.signOut(); return; }
    if (user && what === "signup") return goNext();             // already signed in: go straight to the volunteer page
    // a seat in the 3D room: let the camera glide to it before the panel opens
    const glide = b.dataset.choice && document.body.classList.contains("stage-ready") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const go = b.dataset.href ? () => { location.href = b.dataset.href; } : () => open(what, b);   // the centre's chair opens the centres page
    if (glide) setTimeout(go, 800);
    else go();
  }));

  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) return close();                       // click on the backdrop
    if (e.target.closest("[data-close]")) return close();
    if (e.target.closest("[data-goto-book]")) {                  // on to the volunteer page
      opener = null;
      close();
      goNext();
      return;
    }
    const rs = e.target.closest("[data-resend]");
    if (rs) return resendConfirm(rs);
    const fg = e.target.closest("[data-forgot]");
    if (fg) return sendReset(fg);
    const m = e.target.closest("[data-mode]");
    if (m) { setMode(m.dataset.mode); dlg.querySelector("#acc-email").focus(); }
    const chip = e.target.closest(".chip");
    if (chip) setRole(chip.dataset.value);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = form.email.value.trim(), pw = form.password.value, name = form.name.value.trim();
    let msg = "";
    if (mode === "reset") msg = pw.length < 8 ? "Use a password with at least 8 characters." : "";
    else if (mode === "signup" && !name) msg = "Add your name.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) msg = "Enter your email address, like name@example.com.";
    else if (!pw) msg = "Enter your password.";
    else if (mode === "signup" && pw.length < 8) msg = "Use a password with at least 8 characters.";
    else if (!supabase) msg = "Accounts aren't set up on this copy of the site yet.";
    if (msg) { err.textContent = msg; err.hidden = false; return; }

    err.hidden = true;
    const label = submit.textContent;
    submit.disabled = true;
    submit.textContent = mode === "signup" ? "Creating account…" : mode === "reset" ? "Saving…" : "Logging in…";
    try {
      if (mode === "reset") {
        const { error } = await supabase.auth.updateUser({ password: pw });
        if (error) throw error;
        form.reset();
        showDone("Password changed", "You're logged in with your new password.", true);
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email, password: pw,
          options: { data: { full_name: name, role }, emailRedirectTo: location.origin + location.pathname },
        });
        if (error) throw error;
        // Supabase answers an existing, confirmed email with an empty identities list instead of an error
        if (data.user && data.user.identities?.length === 0) throw new Error("already registered");
        form.reset();
        if (data.session) {
          showDone(`Welcome, ${name}`, role === "centre"
            ? "Your account is ready. Next, type in the access code our team gave your centre."
            : "Your account is ready. Next, add your volunteering details, then apply for a role.", true);
        } else {
          pendingEmail = email;
          showDone("Check your email", `We sent a link to ${email}. Open it to confirm your account, then log in. Nothing after a minute? Look in spam or junk.`, null);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
        form.reset();
        const meta = data.user?.user_metadata || {};
        const first = (meta.full_name || "").split(" ")[0];
        showDone(first ? `Welcome back, ${first}` : "You're logged in", meta.role === "centre"
          ? "You're logged in. Your centre dashboard is on this page."
          : "You're logged in. Open roles and your applications are on the volunteer page.", true);
      }
    } catch (ex) {
      if (/email not confirmed/i.test(ex?.message || "")) { pendingEmail = email; showDone("Confirm your email first", `Open the link we sent to ${email}, then log in. Can't find it? Check spam or junk, or send it again.`, null); return; }
      err.textContent = explain(ex);
      err.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });
}
