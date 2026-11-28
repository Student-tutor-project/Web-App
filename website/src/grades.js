// The grade bar for paid tutoring: an O-Level A2 or its equivalent, per subject.
// DEFAULTS, not yet confirmed by the owner. The same rules are in the SQL function
// result_meets_bar and supabase/functions/report-cards/checks.ts; change all three together.
export const EXAMS = [
  { id: "o_level", label: "O-Level or SEC", grades: ["A1", "A2", "B3", "B4", "C5", "C6", "D7", "E8", "9"], bar: ["A1", "A2"], need: "A1 or A2" },
  { id: "a_level", label: "A-Level", grades: ["A", "B", "C", "D", "E", "S", "U"], bar: ["A"], need: "an A" },
  { id: "school", label: "School report (Sec 1 to 4)", marks: true, need: "70% or more in your latest full-year exam" },
  { id: "ip", label: "IP school report", grades: ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "E", "F"], bar: ["A+", "A"], need: "A or A+" },
  { id: "psle", label: "PSLE", grades: ["AL1", "AL2", "AL3", "AL4", "AL5", "AL6", "AL7", "AL8"], bar: ["AL1", "AL2", "AL3"], need: "AL1 to AL3", primaryOnly: true },
  { id: "ib", label: "IB", grades: ["7", "6", "5", "4", "3", "2", "1"], bar: ["7", "6"], need: "6 or 7" },
  { id: "igcse", label: "IGCSE", grades: ["A*", "A", "B", "C", "D", "E", "F", "G"], bar: ["A*", "A"], need: "A* or A" },
];
export const examById = (id) => EXAMS.find((e) => e.id === id);

export function meetsBar(exam, grade) {
  const e = examById(exam);
  if (!e || grade == null || grade === "") return false;
  if (e.marks) return /^\d{1,3}$/.test(String(grade)) && Number(grade) >= 70 && Number(grade) <= 100;
  return e.bar.includes(String(grade).toUpperCase());
}

export const ROUTE_LABEL = { opencerts: "Verified by SEAB", teacher: "Confirmed by school", manual: "Grades checked" };
