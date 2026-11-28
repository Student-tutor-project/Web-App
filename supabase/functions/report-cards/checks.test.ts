// Runs in Deno (deno test supabase/functions/report-cards/checks.test.ts)
// or Node 22+ (node --experimental-strip-types --test supabase/functions/report-cards/checks.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { combineRisk, examOf, meetsBar, namesMatch, ourSubject, resultsFromTranscript, scanFile, transcriptRows } from "./checks.ts";

const enc = (s: string) => new TextEncoder().encode(s);

test("grade bar", () => {
  assert.ok(meetsBar("o_level", "A2") && meetsBar("o_level", "a1"));
  assert.ok(!meetsBar("o_level", "B3"));
  assert.ok(meetsBar("a_level", "A") && !meetsBar("a_level", "B"));
  assert.ok(meetsBar("school", "70") && !meetsBar("school", "69") && !meetsBar("school", "101") && !meetsBar("school", "abc"));
  assert.ok(meetsBar("psle", "AL3") && !meetsBar("psle", "AL4"));
  assert.ok(meetsBar("ib", "6") && !meetsBar("ib", "5"));
  assert.ok(meetsBar("igcse", "A*") && !meetsBar("igcse", "B"));
  assert.ok(!meetsBar("unknown", "A1"));
});

test("PDF history flags", () => {
  const clean = enc("%PDF-1.7\n/Producer (JasperReports Library)\n%%EOF");
  assert.deepEqual(scanFile(clean, "application/pdf"), []);
  const edited = enc("%PDF-1.7\n/Producer (iLovePDF)\n/CreationDate (D:20250101120000)\n/ModDate (D:20250301120000)\n%%EOF\nmore\n%%EOF");
  const reasons = scanFile(edited, "application/pdf").map((f) => f.level);
  assert.deepEqual(reasons, ["medium", "medium", "info"]);
  const linearized = enc("%PDF-1.7 /Linearized 1 %%EOF xref %%EOF");
  assert.deepEqual(scanFile(linearized, "application/pdf"), []);
});

test("image flags", () => {
  assert.equal(scanFile(enc("JFIF Adobe Photoshop 2025"), "image/jpeg")[0].level, "medium");
  assert.equal(scanFile(enc("jumb c2pa trainedAlgorithmicMedia"), "image/png")[0].level, "high");
  assert.equal(scanFile(enc("jumb c2pa Leica"), "image/jpeg")[0].level, "info");
  assert.deepEqual(scanFile(enc("JFIF Apple iPhone"), "image/jpeg"), []);
});

test("risk", () => {
  assert.equal(combineRisk([], null), "unknown");
  assert.equal(combineRisk([], "low"), "low");
  assert.equal(combineRisk([{ level: "medium", reason: "" }], "low"), "medium");
  assert.equal(combineRisk([{ level: "medium", reason: "" }, { level: "medium", reason: "" }], "low"), "high");
  assert.equal(combineRisk([], "high"), "high");
});

test("names", () => {
  assert.ok(namesMatch("TAN WEI LING", "Wei Ling Tan"));
  assert.ok(namesMatch("Wei Ling", "TAN WEI LING, RACHEL"));
  assert.ok(!namesMatch("Tan Wei Ling", "Lim Wei Ling"));
  assert.ok(!namesMatch("", "Tan"));
});

test("OpenCerts transcript", () => {
  assert.equal(examOf("GCE ORDINARY LEVEL EXAMINATION 2024"), "o_level");
  assert.equal(examOf("Singapore-Cambridge GCE Advanced Level"), "a_level");
  assert.equal(examOf("PSLE"), null);
  assert.equal(ourSubject("ADDITIONAL MATHEMATICS"), "Maths");
  assert.equal(ourSubject("H2 CHEMISTRY"), "Science");
  assert.equal(ourSubject("ENGLISH LANGUAGE"), "English");
  assert.equal(ourSubject("LITERATURE IN ENGLISH"), null);
  const data = { recipient: { name: "TAN WEI LING" }, transcript: [
    { name: "MATHEMATICS", grade: "A2" }, { name: "ADDITIONAL MATHEMATICS", grade: "A1" },
    { name: "PHYSICS", grade: "B3" }, { name: "ENGLISH LANGUAGE", grade: "A1" }, { name: "CHINESE", grade: "A1" } ] };
  const rows = resultsFromTranscript(transcriptRows(data), "o_level", ["Maths", "Science", "English"]);
  assert.deepEqual(rows, [{ subject: "Maths", exam: "o_level", grade: "A1" }, { subject: "English", exam: "o_level", grade: "A1" }]);
});
