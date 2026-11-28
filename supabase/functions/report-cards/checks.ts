// Pure helpers for the report-cards function: the grade bar, file-history flags, name matching and
// reading SEAB OpenCerts transcripts. No network or database here, so test.ts can run them directly.

export type Risk = "low" | "medium" | "high" | "unknown";
export type Flag = { level: "info" | "medium" | "high"; reason: string };

// ---- Grade bar (same table as the SQL result_meets_bar and website/src/grades.js) ----
export function meetsBar(exam: string, grade: string): boolean {
  const g = String(grade).trim().toUpperCase();
  switch (exam) {
    case "o_level": return g === "A1" || g === "A2";
    case "a_level": return g === "A";
    case "school": return /^\d{1,3}$/.test(g) && Number(g) >= 70 && Number(g) <= 100;
    case "ip": return g === "A+" || g === "A";
    case "psle": return ["AL1", "AL2", "AL3"].includes(g);
    case "ib": return g === "6" || g === "7";
    case "igcse": return g === "A*" || g === "A";
    default: return false;
  }
}

// ---- File history: editing tools, saved-over PDFs, AI image labels ----
const EDITORS = /(Photoshop|Illustrator|InDesign|Canva|Sejda|iLovePDF|Smallpdf|PDFescape|PDF-XChange|PhantomPDF|Nitro|PDFelement|Inkscape|GIMP|Affinity|Figma|Pixelmator|Snapseed|PicsArt|Meitu|Lightroom|Microsoft\S* Word|LibreOffice|Google Docs|Pages)/i;
const AI_MAKERS = /(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|DALL[·-]?E|OpenAI|Midjourney|Stable Diffusion|Firefly|Imagen|Gemini|Ideogram|Flux)/i;

function latin1(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

function pdfDate(raw: string | undefined): number | null {
  const m = raw?.match(/D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null;
}

export function scanFile(bytes: Uint8Array, type: string): Flag[] {
  const text = latin1(bytes);
  const flags: Flag[] = [];
  if (type === "application/pdf" || text.startsWith("%PDF")) {
    const tag = (k: string) => text.match(new RegExp(`/${k}\\s*\\(([^)]{0,200})\\)`))?.[1];
    for (const k of ["Producer", "Creator"]) {
      const v = tag(k);
      const hit = v?.match(EDITORS);
      if (hit) flags.push({ level: "medium", reason: `The PDF was made or saved with ${hit[1]}, which can edit text. School systems don't usually use it.` });
    }
    const saves = (text.match(/%%EOF/g) || []).length - (/\/Linearized/.test(text) ? 1 : 0);
    if (saves > 1) flags.push({ level: "medium", reason: `The PDF was changed and saved again ${saves - 1} time${saves > 2 ? "s" : ""} after it was first made.` });
    const made = pdfDate(tag("CreationDate")), changed = pdfDate(tag("ModDate"));
    if (made && changed && changed - made > 60_000) flags.push({ level: "info", reason: "The PDF's last-changed date is later than the date it was made." });
  } else {
    const hit = text.match(EDITORS);
    if (hit) flags.push({ level: "medium", reason: `The photo was saved with ${hit[1]}, an editing app.` });
    const ai = text.match(AI_MAKERS);
    if (ai) flags.push({ level: "high", reason: `The image carries a label from an AI image tool (${ai[1]}).` });
    else if (/c2pa|jumb/i.test(text)) flags.push({ level: "info", reason: "The image has Content Credentials; open it in a C2PA viewer to see its history." });
  }
  return flags;
}

export function combineRisk(flags: Flag[], aiRisk: Risk | null): Risk {
  const high = flags.filter((f) => f.level === "high").length;
  const medium = flags.filter((f) => f.level === "medium").length;
  const fromFlags: Risk = high || medium >= 2 ? "high" : medium ? "medium" : "low";
  const order: Risk[] = ["unknown", "low", "medium", "high"];
  if (!aiRisk || aiRisk === "unknown") return fromFlags === "low" ? "unknown" : fromFlags;
  return order[Math.max(order.indexOf(fromFlags), order.indexOf(aiRisk))];
}

// ---- Names ----
const words = (s: string) => s.toUpperCase().normalize("NFKD").replace(/[^A-Z\s]/g, " ").split(/\s+/).filter((w) => w.length > 1);

// True when every word of the shorter name appears in the longer one (word order and extra names ignored).
export function namesMatch(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)].sort((p, q) => p.length - q.length);
  return x.length > 0 && x.every((w) => y.includes(w));
}

// ---- SEAB OpenCerts transcripts ----
// Our subjects come from exam subject names. A tutor teaching Science can use any of the sciences.
const SUBJECTS: [string, RegExp][] = [
  ["Maths", /MATH/],
  ["Science", /PHYSICS|CHEMISTRY|BIOLOGY|SCIENCE/],
  ["English", /^ENGLISH( LANGUAGE)?$/],
  ["Chinese", /CHINESE/],
];
export function ourSubject(examSubject: string): string | null {
  const s = examSubject.toUpperCase().replace(/^H[123]\s+/, "").trim();
  return SUBJECTS.find(([, re]) => re.test(s))?.[0] ?? null;
}

export function examOf(title: string): "o_level" | "a_level" | null {
  const t = title.toUpperCase();
  if (/ADVANCED|A-LEVEL|A LEVEL|"A" LEVEL/.test(t)) return "a_level";
  if (/ORDINARY|O-LEVEL|O LEVEL|"O" LEVEL|SECONDARY EDUCATION CERTIFICATE/.test(t)) return "o_level";
  return null;
}

type Row = { name: string; grade: string };
// SEAB's exact field names aren't documented publicly, so look for any list of {name|subject, grade}.
export function transcriptRows(data: unknown): Row[] {
  const out: Row[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item && typeof item === "object") {
          const o = item as Record<string, unknown>;
          const name = o.name ?? o.subject ?? o.subjectName ?? o.courseName;
          const grade = o.grade ?? o.result;
          if (typeof name === "string" && (typeof grade === "string" || typeof grade === "number")) out.push({ name, grade: String(grade) });
          else walk(item);
        }
      }
    } else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(data);
  return out;
}

// Best grade per subject we teach, only where it meets the bar.
const RANK: Record<string, string[]> = { o_level: ["A1", "A2"], a_level: ["A"] };
export function resultsFromTranscript(rows: Row[], exam: "o_level" | "a_level", teaches: string[]) {
  const best = new Map<string, string>();
  for (const r of rows) {
    const subject = ourSubject(r.name);
    const grade = r.grade.trim().toUpperCase();
    if (!subject || !teaches.includes(subject) || !meetsBar(exam, grade)) continue;
    const prev = best.get(subject);
    if (!prev || RANK[exam].indexOf(grade) < RANK[exam].indexOf(prev)) best.set(subject, grade);
  }
  return [...best].map(([subject, grade]) => ({ subject, exam, grade }));
}
