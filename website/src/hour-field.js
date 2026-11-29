// The office's backdrop follows the time in Singapore, like the 3D room's light does (daylight.js).
// As the room dims on scroll, it dims into the colour of the sky outside right now: a deep morning blue,
// the petrol of a Singapore afternoon, a brick-red sunset, or night. Flat colour, set once on load.
// Kept apart from daylight.js so the homepage does not have to load three.js for it. Preview with ?hour=18.
const PHASES = [
  { from: 0,    name: "night",     field: "#0B1A3A" },
  { from: 5.5,  name: "morning",   field: "#0F3A7A" },
  { from: 11,   name: "afternoon", field: "#0B5260" },
  { from: 16,   name: "evening",   field: "#6B2A1C" },
  { from: 20,   name: "night",     field: "#0B1A3A" },
];

function hourNow() {
  const forced = parseFloat(new URLSearchParams(location.search).get("hour"));
  if (Number.isFinite(forced)) return ((forced % 24) + 24) % 24;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
  return get("hour") + get("minute") / 60;
}

export function initHourField() {
  const h = hourNow();
  const phase = PHASES.filter((p) => p.from <= h).pop();
  document.documentElement.style.setProperty("--hour-field", phase.field);
  document.documentElement.dataset.hour = phase.name;
  const line = document.querySelector("[data-hour-line]");
  if (line) {
    line.textContent = `It's ${phase.name} in Singapore, so the room is ${phase.name} colours too.`;
    line.hidden = false;
  }
}
