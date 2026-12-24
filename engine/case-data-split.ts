/**
 * SERVER-ONLY. Case-split step 2: which public cases have had their private side moved to the private mirror
 * (GeorgeShani/whodunit-cases). The list is the committed `case-data.split.json` (an array of case ids), empty until
 * the first case is split.
 *
 * Marvin's hard-failure rule: for a listed case whose private data is missing (fetch failed, token absent, or the
 * mirror has no `cases/<id>/`), the build fails, and at runtime the loader throws instead of falling back to the
 * public files. While the list is empty, a missing token or failed fetch only warns.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const SPLIT_LIST_FILE = "case-data.split.json";
export const LOCK_FILE = "case-data.lock";
const CASE_ID_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** Parse the split list. Throws on anything but a JSON array of valid public case ids. */
export function parseSplitList(text: string): string[] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error(`${SPLIT_LIST_FILE} is not valid JSON`);
  }
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && CASE_ID_RE.test(x) && !x.startsWith("_"))) {
    throw new Error(`${SPLIT_LIST_FILE} must be a JSON array of public case ids`);
  }
  return [...new Set(v as string[])].sort();
}

/** Parse the lock file: exactly one full 40-hex commit SHA (surrounding whitespace ignored). */
export function parseLock(text: string): string {
  const sha = text.trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`${LOCK_FILE} must hold one full 40-character lowercase commit SHA`);
  return sha;
}

/** The committed split list for the repo at `root` (default: cwd). A missing file means no split cases. */
export function readSplitList(root = process.cwd()): string[] {
  const p = path.join(root, SPLIT_LIST_FILE);
  if (!existsSync(p)) return [];
  return parseSplitList(readFileSync(p, "utf8"));
}

export function isSplitCase(caseId: string, root = process.cwd()): boolean {
  return readSplitList(root).includes(caseId);
}

/** True when the mirror root holds private data for the case (`cases/<id>/` with at least one file). */
export function hasPrivateCaseData(privateRoot: string | undefined, caseId: string): boolean {
  if (!privateRoot) return false;
  return existsSync(path.join(privateRoot, "cases", caseId));
}

export class PrivateCaseDataMissingError extends Error {
  constructor(public readonly caseId: string) {
    super(`Private case data for "${caseId}" is missing`);
    this.name = "PrivateCaseDataMissingError";
  }
}

/**
 * Build-time check (scripts/fetch-case-data): which listed split cases have no private data under `privateRoot`.
 * `fetchOk` false means the mirror is absent or stale, so every listed case counts as missing.
 */
export function missingSplitCases(splitIds: readonly string[], privateRoot: string | undefined, fetchOk: boolean): string[] {
  return splitIds.filter((id) => !fetchOk || !hasPrivateCaseData(privateRoot, id));
}
