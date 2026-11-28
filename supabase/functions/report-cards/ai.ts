// Claude reads the report card and says what looks wrong. It only advises: a person decides.
import Anthropic from "npm:@anthropic-ai/sdk@1.8.0";
import type { Risk } from "./checks.ts";

export type Reading = {
  is_report_card: boolean;
  name_on_document: string | null;
  school: string | null;
  level_on_document: string | null;
  year: string | null;
  results: { subject: string; mark_or_grade: string }[];
  mismatches: string[];
  tamper_signs: string[];
  nric_visible: boolean;
  risk: Risk;
};

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_report_card", "name_on_document", "school", "level_on_document", "year", "results", "mismatches", "tamper_signs", "nric_visible", "risk"],
  properties: {
    is_report_card: { type: "boolean" },
    name_on_document: { type: ["string", "null"] },
    school: { type: ["string", "null"] },
    level_on_document: { type: ["string", "null"], description: "Class or level shown, e.g. Sec 3, Year 5, P6" },
    year: { type: ["string", "null"] },
    results: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["subject", "mark_or_grade"],
        properties: { subject: { type: "string" }, mark_or_grade: { type: "string" } },
      },
    },
    mismatches: { type: "array", items: { type: "string" }, description: "Differences from what the tutor claimed, one plain sentence each" },
    tamper_signs: { type: "array", items: { type: "string" }, description: "Signs of editing or AI generation, one plain sentence each" },
    nric_visible: { type: "boolean", description: "A full NRIC, FIN or birth certificate number is readable" },
    risk: { type: "string", enum: ["low", "medium", "high"] },
  },
};

const SYSTEM = `You check Singapore school report cards and exam result slips that student tutors upload to prove their grades.
You advise a human reviewer; you never approve or reject anyone. Be specific and plain. Do not guess: if something cannot be read, say so.
Look for: a name that differs from the tutor's account name; grades or marks that differ from what the tutor claimed; marks that don't fit their grade band (O-Level A1 75+, A2 70-74, B3 65-69); totals or averages that don't add up; fonts, spacing, alignment or colour that change around grades or the name; pasted or blurred patches; warped logos or text, impossible dates, or a school name that does not exist in Singapore, which suggest AI generation; a level on the card that doesn't fit the tutor's stated age band.
risk: low = nothing odd; medium = something a reviewer must look at; high = strong signs of editing, AI generation, or a different person's card.`;

export async function readCard(opts: {
  bytes: Uint8Array; mediaType: string; accountName: string; ageBand: string | null;
  claimed: { subject: string; exam: string; grade: string; year: number | null }[];
}): Promise<Reading> {
  const client = new Anthropic(); // ANTHROPIC_API_KEY from the function's secrets
  const data = encodeBase64(opts.bytes);
  const file = opts.mediaType === "application/pdf"
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: opts.mediaType as "image/jpeg" | "image/png" | "image/webp", data } };

  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{
      role: "user",
      content: [
        file,
        { type: "text", text: `Tutor's account name: ${opts.accountName}\nAge band they gave: ${opts.ageBand ?? "not given"}\nResults they claim: ${JSON.stringify(opts.claimed)}` },
      ],
    }],
  } as never) as unknown as { stop_reason: string; content: { type: string; text?: string }[] };

  if (response.stop_reason === "refusal") throw new Error("The AI declined to read this file");
  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) throw new Error(`No answer from the AI (${response.stop_reason})`);
  return JSON.parse(text) as Reading;
}

function encodeBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const AI_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
