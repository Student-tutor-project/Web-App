// The page for community centres: parts of each section rise in as it enters, and the
// "write a role" form redraws the student's view of the role as the centre types.
import "./style.css";
import "./centres.css";
import "./daylight.css";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- entrances: hidden only once the script runs, so the page reads without it ----
if (!REDUCED && "IntersectionObserver" in window) {
  document.documentElement.classList.add("reveal-on");
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("is-in");
    io.unobserve(e.target);
  }), { rootMargin: "0px 0px -12% 0px" });
  // stagger siblings that enter together: heading, then text, then picture
  $$("[data-reveal]").forEach((el) => {
    const sibs = [...el.parentElement.children].filter((c) => c.hasAttribute("data-reveal"));
    el.style.setProperty("--d", `${Math.min(sibs.indexOf(el), 5) * 80}ms`);
    io.observe(el);
  });
}

// ---- in-page links scroll under the fixed bar ----
$$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
  const el = $(a.getAttribute("href"));
  if (!el) return;
  e.preventDefault();
  window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 72, behavior: REDUCED ? "auto" : "smooth" });
  history.replaceState(null, "", a.getAttribute("href"));
}));

// ---- the live preview ----
const form = $(".cc-try__form");
if (form) {
  const out = (k) => $(`[data-out="${k}"]`);
  const preview = $(".cc-try__preview .ui-role");
  let n = 4;

  const draw = () => {
    const title = form.title.value.trim() || "Name your role";
    const subject = $('[data-name="subject"] [aria-checked="true"]', form)?.dataset.value || "";
    out("title").textContent = title;
    out("title").classList.toggle("is-empty", !form.title.value.trim());
    out("when").textContent = `${form.day.value}, ${form.time.value}`;
    out("places").textContent = `0 of ${n} filled`;
    out("tags").textContent = [subject, "At the centre", "Age 13 and up"].filter(Boolean).join(" · ");
    if (!REDUCED) { preview.classList.remove("is-pulse"); void preview.offsetWidth; preview.classList.add("is-pulse"); }
  };

  form.addEventListener("input", draw);
  form.addEventListener("change", draw);
  form.addEventListener("submit", (e) => e.preventDefault());
  $$('[data-name="subject"] .chip', form).forEach((c) => c.addEventListener("click", () => {
    $$('[data-name="subject"] .chip', form).forEach((x) => x.setAttribute("aria-checked", String(x === c)));
    draw();
  }));
  $$(".stepper__btn", form).forEach((b) => b.addEventListener("click", () => {
    n = Math.max(1, Math.min(20, n + Number(b.dataset.step)));
    $("#t-n").textContent = n;
    draw();
  }));
  draw();
}
