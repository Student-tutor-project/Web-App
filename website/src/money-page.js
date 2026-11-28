// The first-month calculator on money.html: four weeks of lessons, and what a
// half-of-the-first-month commission would take from the tutor. Works without this
// script too: the page ships with the S$35, 1.5-hour example filled in.
const $ = (s) => document.querySelector(s);
const sgd = new Intl.NumberFormat("en-SG", { style: "currency", currency: "SGD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const money = (n) => `S${sgd.format(n)}`;

function update() {
  const rate = Number($("#cut-rate").value), hours = Number($("#cut-hours").value);
  const ok = rate > 0 && rate <= 500 && hours > 0 && hours <= 40;
  const month = ok ? rate * hours * 4 : 0;
  $('[data-cut="month"]').textContent = ok ? money(month) : "–";
  $('[data-cut="agency"]').textContent = ok ? money(month / 2) : "–";
}
["#cut-rate", "#cut-hours"].forEach((id) => $(id).addEventListener("input", update));
update();
