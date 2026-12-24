/**
 * SERVER-ONLY. Case-split step 2: the /api/health `caseData` flag. For each public case, "private" when the private
 * mirror (CASE_DATA_DIR, ../whodunit-cases or the fetched .case-data/) has `cases/<id>/`, else "public". A listed split
 * case whose private data is missing is "missing" (the loader refuses it). Names and sources only, never contents.
 */
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { listPublicCaseIds } from "@/engine/case-registry";
import { resolvePrivateRoot } from "@/engine/case-private";
import { hasPrivateCaseData, readSplitList } from "@/engine/case-data-split";

export type CaseDataSource = "private" | "public" | "missing";

export function caseDataSources(casesDir = DEFAULT_CASES_DIR, env: NodeJS.Dict<string> = process.env, root = process.cwd()): Record<string, CaseDataSource> {
  const privateRoot = resolvePrivateRoot(casesDir, DEFAULT_CASES_DIR, env);
  let split: string[] = [];
  try {
    split = readSplitList(root);
  } catch {
    split = [];
  }
  const out: Record<string, CaseDataSource> = {};
  for (const id of listPublicCaseIds(casesDir)) {
    if (hasPrivateCaseData(privateRoot, id)) out[id] = "private";
    else out[id] = split.includes(id) ? "missing" : "public";
  }
  return out;
}
