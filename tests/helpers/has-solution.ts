/**
 * Local gitignored solution.json, or a valid CASE_SOLUTION_<ID> env value.
 * Env-backed cases (Blackwood, Tallyho) use this so tests can skip cleanly
 * when neither source is present.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { readSolutionFromEnv } from "@/engine/solution";
import { resolvePrivateRoot } from "@/engine/case-private";
import { readSplitList } from "@/engine/case-data-split";

/** A split case whose private mirror data (cases/<id>/) is not available. */
export function splitCaseWithoutMirror(caseId: string): boolean {
  let split: string[];
  try {
    split = readSplitList();
  } catch {
    return false;
  }
  if (!split.includes(caseId)) return false;
  const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
  return !root || !existsSync(path.join(root, "cases", caseId));
}

export function hasLocalOrEnvSolution(caseId: string, casesDir = DEFAULT_CASES_DIR): boolean {
  // Case-split step 3: a split case also needs its private mirror data, or the loader refuses it.
  if (casesDir === DEFAULT_CASES_DIR && splitCaseWithoutMirror(caseId)) return false;
  const mirror = casesDir === DEFAULT_CASES_DIR ? resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR) : undefined;
  const mirrorSolution = !!mirror && existsSync(path.join(mirror, "cases", caseId, "solution.json"));
  return mirrorSolution || existsSync(path.join(casesDir, caseId, "solution.json")) || readSolutionFromEnv(caseId).ok;
}
