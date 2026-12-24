/**
 * SERVER-ONLY case loader. Reads cases/<caseId>/ from disk, validates every
 * file with Zod, runs referential checks, and returns a LoadedCase (which
 * includes the solution, so never send it to the client; use
 * getPublicCaseView from engine/public-view.ts instead).
 */
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import {
  CaseEnvelopeSchema,
  CaseIdSchema,
  EvidenceFileSchema,
  TimelineFileSchema,
  type CaseEnvelope,
  type LoadedCase,
  type PlayableCase,
  type SolvedCase,
} from "./case-schema";
import { checkCaseReferences, formatIssue, type CaseIssue } from "./case-validation";
import { mergeEndings, PublicEndingsSchema, type PublicEndings } from "./endings";
import { canonicalCaseId } from "@/lib/case-aliases";
import { mergePrivate, resolvePrivateRoot } from "./case-private";
import { hasPrivateCaseData, isSplitCase, PrivateCaseDataMissingError } from "./case-data-split";
import {
  CaseSolutionSchema,
  caseSolutionEnvName,
  readSolutionFromEnv,
  type CaseSolution,
} from "./solution";
import { CharacterSchema, type Character, type Evidence, type TimelineEntry } from "./types";

export const DEFAULT_CASES_DIR = path.join(process.cwd(), "cases");

export class CaseValidationError extends Error {
  constructor(
    public readonly caseId: string,
    public readonly issues: CaseIssue[],
  ) {
    super(`Case "${caseId}" is invalid:\n${issues.map((i) => `  - ${formatIssue(i)}`).join("\n")}`);
    this.name = "CaseValidationError";
  }
}

export interface CaseValidationResult {
  caseId: string;
  issues: CaseIssue[];
  /** Present only when there are no issues at all (includes a valid solution). */
  data?: LoadedCase;
  /**
   * Playable case data when the only problem is a missing or invalid solution (file or env).
   * The game can still load; accusations fail closed. Never present alongside `data`.
   */
  playable?: PlayableCase;
}

function isSolutionIssue(issue: CaseIssue): boolean {
  // "private:solution.json": the private mirror's solution (case-split step 1) is a solution-only problem too.
  return issue.file === "solution.json" || issue.file === "private:solution.json" || issue.file.startsWith("CASE_SOLUTION_");
}

function zodIssues(file: string, error: z.ZodError): CaseIssue[] {
  return error.issues.map((i) => ({
    file,
    path: i.path.length ? i.path.join(".") : undefined,
    message: i.message,
  }));
}

/**
 * Read JSON, telling a missing file from an unreadable or invalid one. `missing` is true only when the file does not exist.
 */
async function readJsonState(dir: string, file: string): Promise<{ value: unknown; missing: boolean; error?: string }> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, file), "utf8");
  } catch (e) {
    return { value: undefined, missing: (e as NodeJS.ErrnoException).code === "ENOENT" };
  }
  try {
    return { value: JSON.parse(raw), missing: false };
  } catch (e) {
    return { value: undefined, missing: false, error: (e as Error).message };
  }
}

async function readJson(dir: string, file: string, issues: CaseIssue[], optional = false): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, file), "utf8");
  } catch {
    if (!optional) issues.push({ file, message: "file is missing" });
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    issues.push({ file, message: `invalid JSON: ${(e as Error).message}` });
    return undefined;
  }
}

/** Load + validate a case, collecting every issue instead of throwing. */
export interface CaseLoadOptions {
  /**
   * Private mirror root (see engine/case-private.ts). undefined: resolve it (CASE_DATA_DIR, ../whodunit-cases, .case-data/);
   * null: no mirror. Tests pass an explicit directory.
   */
  privateDir?: string | null;
}

/** Private character files in the mirror with no public twin (split.md §5: an error). */
async function unpairedPrivateCharacters(pubDir: string, privDir: string): Promise<string[]> {
  let priv: string[];
  try {
    priv = (await readdir(path.join(privDir, "characters"))).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  let pub = new Set<string>();
  try {
    pub = new Set(await readdir(path.join(pubDir, "characters")));
  } catch {
    /* reported as a missing folder below */
  }
  return priv.filter((f) => !pub.has(f)).sort();
}

export async function validateCase(caseId: string, casesDir = DEFAULT_CASES_DIR, opts: CaseLoadOptions = {}): Promise<CaseValidationResult> {
  const issues: CaseIssue[] = [];
  const requestedId = caseId;
  caseId = canonicalCaseId(caseId);
  if (!CaseIdSchema.safeParse(caseId).success || !CaseIdSchema.safeParse(requestedId).success) {
    return { caseId: requestedId, issues: [{ file: requestedId, message: "invalid case id (lowercase kebab/snake case)" }] };
  }
  const dir = path.join(casesDir, caseId);
  // Case-split step 1: optional private mirror. Absent: every read below is exactly as before.
  const privateRoot = opts.privateDir === null ? undefined : (opts.privateDir ?? resolvePrivateRoot(casesDir, DEFAULT_CASES_DIR));
  const mirrorDir = privateRoot && !caseId.startsWith("_") ? path.join(privateRoot, "cases", caseId) : undefined;
  const privDir = mirrorDir && existsSync(mirrorDir) ? mirrorDir : undefined;
  // Case-split step 2 (Marvin's hard-failure rule): a case on the committed split list must have its private data.
  // Missing: throw, never fall back to the public files. Only for the repo's own cases/ (runtime and validator).
  if (
    opts.privateDir === undefined &&
    path.resolve(casesDir) === path.resolve(DEFAULT_CASES_DIR) &&
    !privDir &&
    isSplitCase(caseId) &&
    !hasPrivateCaseData(privateRoot, caseId)
  ) {
    throw new PrivateCaseDataMissingError(caseId);
  }
  /** Read a public file and, when the mirror has the same file, merge the mirror's copy over it (private wins). */
  const readMerged = async (file: string, issues: CaseIssue[], optional = false): Promise<unknown> => {
    if (!privDir) return readJson(dir, file, issues, optional);
    // Public read without recording issues yet: the mirror may supply a file that left the public tree.
    const pubState = await readJsonState(dir, file);
    if (pubState.error !== undefined) issues.push({ file, message: `invalid JSON: ${pubState.error}` });
    else if (pubState.value === undefined && !pubState.missing) issues.push({ file, message: "file is unreadable" });
    const pub = pubState.value;
    const p = await readJsonState(privDir, file);
    if (p.missing) {
      if (pub === undefined && pubState.missing && !optional) issues.push({ file, message: "file is missing" });
      return pub;
    }
    if (p.error !== undefined || p.value === undefined) {
      issues.push({ file: `private:${file}`, message: p.error !== undefined ? `invalid JSON: ${p.error}` : "file is unreadable" });
      return pub;
    }
    const base = pub === undefined && optional ? (file === "endings.json" ? {} : undefined) : pub;
    if (file === "timeline.json" || base === undefined) return p.value; // whole-file private, or public file absent
    return mergePrivate(base, p.value);
  };

  let envelope: CaseEnvelope | undefined;
  const caseRaw = await readMerged("case.json", issues);
  if (caseRaw !== undefined) {
    const r = CaseEnvelopeSchema.safeParse(caseRaw);
    if (r.success) {
      envelope = r.data;
      if (envelope.id !== caseId) {
        issues.push({ file: "case.json", path: "id", message: `id "${envelope.id}" must equal the folder name "${caseId}"` });
      }
    } else issues.push(...zodIssues("case.json", r.error));
  }

  let timeline: TimelineEntry[] | undefined;
  const tlRaw = await readMerged("timeline.json", issues);
  if (tlRaw !== undefined) {
    const r = TimelineFileSchema.safeParse(tlRaw);
    if (r.success) timeline = r.data;
    else issues.push(...zodIssues("timeline.json", r.error));
  }

  let evidence: Evidence[] | undefined;
  const evRaw = await readMerged("evidence.json", issues);
  if (evRaw !== undefined) {
    const r = EvidenceFileSchema.safeParse(evRaw);
    if (r.success) evidence = r.data;
    else issues.push(...zodIssues("evidence.json", r.error));
  }

  let solution: CaseSolution | undefined;
  // File first (committed solutions and local authoring). If the file is absent, a server-only
  // CASE_SOLUTION_<ID> env var may supply base64 JSON. Never log the value.
  // Case-split step 1: a mirror solution.json wins over the local file and CASE_SOLUTION_<ID> (same precedence as a local file).
  let mirrorSol: unknown;
  if (privDir) {
    const p = await readJsonState(privDir, "solution.json");
    if (!p.missing) {
      if (p.error !== undefined || p.value === undefined) issues.push({ file: "private:solution.json", message: p.error !== undefined ? `invalid JSON: ${p.error}` : "file is unreadable" });
      else mirrorSol = p.value;
    }
  }
  const solRaw = mirrorSol !== undefined ? mirrorSol : await readJson(dir, "solution.json", issues, true);
  if (solRaw !== undefined) {
    const r = CaseSolutionSchema.safeParse(solRaw);
    if (r.success) solution = r.data;
    else issues.push(...zodIssues(mirrorSol !== undefined ? "private:solution.json" : "solution.json", r.error));
  } else {
    const fromEnv = readSolutionFromEnv(caseId);
    if (fromEnv.ok) solution = fromEnv.solution;
    else if (fromEnv.reason === "invalid") {
      issues.push({ file: caseSolutionEnvName(caseId), message: "environment solution is invalid" });
    } else {
      issues.push({ file: "solution.json", message: "file is missing" });
    }
  }

  // endings.json is optional. Culprit-naming parts may live on the solution (file or CASE_SOLUTION_* env) instead.
  let fileEndings: PublicEndings | undefined;
  const endRaw = await readMerged("endings.json", issues, true);
  if (endRaw !== undefined) {
    const r = PublicEndingsSchema.safeParse(endRaw);
    if (r.success) fileEndings = r.data;
    else issues.push(...zodIssues("endings.json", r.error));
  }
  const endings = mergeEndings(fileEndings, solution?.endings);
  // After the merge, strip endings so LoadedCase.solution is the id payload on both the file and env
  // paths. Nothing prompt-facing should see ending prose on the solution object.
  if (solution?.endings) {
    const { endings: _secret, ...rest } = solution;
    solution = rest;
  }

  const characters: Character[] = [];
  let charFiles: string[] = [];
  try {
    charFiles = (await readdir(path.join(dir, "characters"))).filter((f) => f.endsWith(".json")).sort();
  } catch {
    issues.push({ file: "characters/", message: "folder is missing" });
  }
  if (privDir) {
    for (const f of await unpairedPrivateCharacters(dir, privDir)) issues.push({ file: `private:characters/${f}`, message: "private character file has no public twin" });
  }
  if (charFiles.length < 2 && issues.every((i) => i.file !== "characters/")) {
    issues.push({ file: "characters/", message: `need at least 2 character files, found ${charFiles.length}` });
  }
  for (const f of charFiles) {
    const file = `characters/${f}`;
    const raw = await readMerged(file, issues);
    if (raw === undefined) continue;
    const r = CharacterSchema.safeParse(raw);
    if (!r.success) {
      issues.push(...zodIssues(file, r.error));
      continue;
    }
    if (`${r.data.id}.json` !== f) issues.push({ file, path: "id", message: `id "${r.data.id}" must match the file name (expected ${r.data.id}.json)` });
    characters.push(r.data);
  }
  // L4: honour case.json characterOrder (suspect cards / accuse grid). Omitted: keep alphabetical file order.
  if (envelope?.characterOrder?.length) {
    const order = new Map(envelope.characterOrder.map((id, i) => [id, i] as const));
    characters.sort((a, b) => {
      const ai = order.get(a.id);
      const bi = order.get(b.id);
      if (ai != null && bi != null && ai !== bi) return ai - bi;
      if (ai != null && bi == null) return -1;
      if (ai == null && bi != null) return 1;
      return a.id.localeCompare(b.id);
    });
  }

  if (!envelope || !timeline || !evidence) return { caseId, issues };
  const playable = { ...envelope, timeline, evidence, characters, ...(endings ? { endings } : {}) };
  if (issues.length || !solution) {
    return { caseId, issues, ...(issues.every(isSolutionIssue) ? { playable } : {}) };
  }

  const data: LoadedCase = { ...playable, solution };
  issues.push(...checkCaseReferences(data));
  return issues.length ? { caseId, issues } : { caseId, issues, data };
}

/** Load a fully validated case (solution required) or throw CaseValidationError. */
export async function loadCase(caseId: string, casesDir = DEFAULT_CASES_DIR, opts: CaseLoadOptions = {}): Promise<LoadedCase> {
  const result = await validateCase(caseId, casesDir, opts);
  if (!result.data) throw new CaseValidationError(caseId, result.issues);
  return result.data;
}

/**
 * Load a case for play even when the solution file / env is missing or invalid.
 * Accusations must fail closed in character when `solution` is absent.
 */
export async function loadPlayableCase(caseId: string, casesDir = DEFAULT_CASES_DIR, opts: CaseLoadOptions = {}): Promise<PlayableCase> {
  const result = await validateCase(caseId, casesDir, opts);
  if (result.data) return result.data;
  if (result.playable && result.issues.every(isSolutionIssue)) return result.playable;
  throw new CaseValidationError(caseId, result.issues);
}

const cache = new Map<string, Promise<PlayableCase>>();

/** Memoized loadCase for request handlers (cases are static files). */
export function getCase(caseId: string, casesDir = DEFAULT_CASES_DIR, opts: CaseLoadOptions = {}): Promise<PlayableCase> {
  const key = `${casesDir}::${caseId}::${opts.privateDir === undefined ? "" : String(opts.privateDir)}`;
  let p = cache.get(key);
  if (!p) {
    p = loadPlayableCase(caseId, casesDir, opts);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}
