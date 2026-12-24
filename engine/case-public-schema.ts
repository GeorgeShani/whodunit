/**
 * SERVER-ONLY. Case-split step 3: checks the PUBLIC half of a split case (split.md section 5, "Schema implications").
 *
 * For a case on the committed split list (case-data.split.json):
 *  - the public files must parse against the partial public schemas: required fields that moved to the private mirror
 *    (evidence description, character goals and personality scores, lead closesWhen) are optional here;
 *  - no private key or private file may remain in the public tree (split.md section 5 layout): case.json facts and
 *    lead opensWhen/closesWhen, evidence relatedFactIds/relatedCharacters and the proving/decoy clue texts, the
 *    character inner world and numeric personality scores, timeline.json (a local gitignored solution.json stays allowed as the authoring fallback);
 *  - timeline.json is optional in the public tree and required after the merge.
 * The merged case is still validated with today's full schemas by validateCase.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CaseEnvelopeSchema } from "./case-schema";
import { CharacterSchema, EvidenceSchema, LeadSchema, PersonalitySchema } from "./types";
import type { CaseIssue } from "./case-validation";

const NUMS = ["confidence", "nervousness", "arrogance", "honesty", "impulsiveness", "empathy", "aggression"] as const;

const PublicPersonalitySchema = PersonalitySchema.partial({
  confidence: true,
  nervousness: true,
  arrogance: true,
  honesty: true,
  impulsiveness: true,
  empathy: true,
  aggression: true,
});
const PublicLeadSchema = LeadSchema.partial({ closesWhen: true });
export const PublicCaseEnvelopeSchema = CaseEnvelopeSchema.extend({
  facts: z.array(z.unknown()).optional(),
  leads: z.array(PublicLeadSchema).optional(),
});
export const PublicEvidenceFileSchema = z.array(EvidenceSchema.partial({ description: true })).min(1);
export const PublicCharacterSchema = CharacterSchema.extend({
  personality: PublicPersonalitySchema,
  goals: z.array(z.unknown()).optional(),
});

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function readJson(p: string): { value?: unknown; error?: string; missing?: boolean } {
  if (!existsSync(p)) return { missing: true };
  try {
    return { value: JSON.parse(readFileSync(p, "utf8")) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

function zodIssues(file: string, err: z.ZodError): CaseIssue[] {
  return err.issues.map((i) => ({ file, path: i.path.join("."), message: i.message }));
}

/** Validate the public half of split case caseId in casesDir. Returns issues (empty when fine). */
export function checkPublicHalf(caseId: string, casesDir: string): CaseIssue[] {
  const dir = path.join(casesDir, caseId);
  const issues: CaseIssue[] = [];
  const priv = (file: string, p: string, what: string) =>
    issues.push({ file, path: p, message: what + " is private and must not be in the public file" });

  for (const f of ["timeline.json"]) {
    if (existsSync(path.join(dir, f))) issues.push({ file: f, message: f + " is private (whole file) and must not be in the public tree" });
  }

  const c = readJson(path.join(dir, "case.json"));
  if (c.missing) issues.push({ file: "case.json", message: "file is missing" });
  else if (c.error !== undefined) issues.push({ file: "case.json", message: "invalid JSON: " + c.error });
  else {
    const r = PublicCaseEnvelopeSchema.safeParse(c.value);
    if (!r.success) issues.push(...zodIssues("case.json", r.error));
    if (isObj(c.value)) {
      if ("facts" in c.value) priv("case.json", "facts", "facts");
      if (Array.isArray(c.value.leads)) {
        c.value.leads.forEach((l, i) => {
          if (!isObj(l)) return;
          for (const k of ["opensWhen", "closesWhen"]) if (k in l) priv("case.json", "leads." + i + "." + k, "lead " + k);
        });
      }
    }
  }

  const e = readJson(path.join(dir, "evidence.json"));
  if (e.missing) issues.push({ file: "evidence.json", message: "file is missing" });
  else if (e.error !== undefined) issues.push({ file: "evidence.json", message: "invalid JSON: " + e.error });
  else {
    const r = PublicEvidenceFileSchema.safeParse(e.value);
    if (!r.success) issues.push(...zodIssues("evidence.json", r.error));
    if (Array.isArray(e.value)) {
      e.value.forEach((x, i) => {
        if (!isObj(x)) return;
        for (const k of ["relatedFactIds", "relatedCharacters"]) if (k in x) priv("evidence.json", i + "." + k, k);
      });
    }
  }

  let files: string[] = [];
  try {
    files = readdirSync(path.join(dir, "characters")).filter((f) => f.endsWith(".json")).sort();
  } catch {
    issues.push({ file: "characters/", message: "folder is missing" });
  }
  for (const f of files) {
    const file = "characters/" + f;
    const j = readJson(path.join(dir, "characters", f));
    if (j.error !== undefined) {
      issues.push({ file, message: "invalid JSON: " + j.error });
      continue;
    }
    const r = PublicCharacterSchema.safeParse(j.value);
    if (!r.success) issues.push(...zodIssues(file, r.error));
    if (!isObj(j.value)) continue;
    for (const k of ["goals", "knownFactIds", "beliefs", "secrets", "relationships", "intendedLies", "forbiddenPhrases"]) {
      if (k in j.value) priv(file, k, k);
    }
    if (isObj(j.value.personality)) {
      for (const k of NUMS) if (k in j.value.personality) priv(file, "personality." + k, "personality." + k);
    }
  }
  return issues;
}
