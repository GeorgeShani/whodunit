/**
 * Raw bytes of a case's solution as authored, from wherever the loader reads it: the private mirror (CASE_DATA_DIR, ../whodunit-cases, .case-data/),
 * the local gitignored cases/<id>/solution.json, or the base64
 * CASE_SOLUTION_<ID> env value. Undefined when none is present (tests skip).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { resolvePrivateRoot } from "@/engine/case-private";
import { caseSolutionEnvName } from "@/engine/solution";

export function solutionSourceBytes(caseId: string): Buffer | undefined {
  // Mirror first, then the local file: the same order the loader uses.
  const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
  const mirror = root && path.join(root, "cases", caseId, "solution.json");
  if (mirror && existsSync(mirror)) return readFileSync(mirror);
  const local = path.join(DEFAULT_CASES_DIR, caseId, "solution.json");
  if (existsSync(local)) return readFileSync(local);
  const env = process.env[caseSolutionEnvName(caseId)];
  if (env && env.trim() !== "") return Buffer.from(env, "base64");
  return undefined;
}

/**
 * cases/blackwood/evals/leak-scenarios.json (moves to the private mirror in a later step): the mirror's copy when the
 * mirror has one, else the public repo's copy.
 */
export function leakScenariosPath(): string {
  const rel = path.join("cases", "blackwood", "evals", "leak-scenarios.json");
  const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
  if (root && existsSync(path.join(root, rel))) return path.join(root, rel);
  return path.join(process.cwd(), rel);
}
