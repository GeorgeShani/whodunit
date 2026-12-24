/**
 * Case-split step 3: the private mirror root for tests that copy cases/blackwood into a temp dir (a temp cases dir
 * never resolves the mirror itself). Undefined when no mirror is available, so the copy loads as a plain folder.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { resolvePrivateRoot } from "@/engine/case-private";

export function mirrorForCopies(): string | undefined {
  const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
  return root && existsSync(path.join(root, "cases")) ? root : undefined;
}

/** True when the private mirror with Blackwood's private data is available. */
export function hasBlackwoodMirror(): boolean {
  const root = mirrorForCopies();
  return !!root && existsSync(path.join(root, "cases", "blackwood", "timeline.json"));
}

/**
 * Escape hatch for local Tallyho-only work: CASE_DATA_ALLOW_MISSING_SPLIT=1 lets split-case tests skip when the
 * private mirror is absent. Off by default, and ignored in CI and on Vercel, where missing split data always fails.
 */
export function allowMissingSplit(): boolean {
  return process.env.CASE_DATA_ALLOW_MISSING_SPLIT === "1" && !process.env.CI && !process.env.VERCEL;
}

/**
 * The mirror root holding Blackwood's private data. Throws when it is missing (Blackwood is split, so missing
 * private data must fail loudly, never skip), unless the explicit local escape hatch is set; then undefined.
 */
export function requireBlackwoodMirror(what = "Blackwood's private data"): string | undefined {
  const root = mirrorForCopies();
  if (root && existsSync(path.join(root, "cases", "blackwood", "timeline.json"))) return root;
  if (allowMissingSplit()) return undefined;
  // Greptile P2 (#134): name the case the missing file belongs to, not always Blackwood.
  const tallyho = /tallyho/i.test(what);
  const caseName = tallyho ? "Tallyho" : "Blackwood";
  throw new Error(
    `${what} is missing: ${caseName} is in case-data.split.json and its private mirror is not available. ` +
      "Fix: set CASE_DATA_DIR to a checkout of GeorgeShani/whodunit-cases, or fetch it (scripts/fetch-case-data.ts with CASE_DATA_TOKEN). " +
      `For local work without the ${tallyho ? "Tallyho" : "Blackwood"} mirror, CASE_DATA_ALLOW_MISSING_SPLIT=1 skips these tests instead (ignored in CI and on Vercel).`,
  );
}

/** Load an answer-shaped suite (or data module) from the private mirror. Throws when the mirror or the file is missing. */
export async function importFromMirror(rel: string): Promise<boolean> {
  const root = requireBlackwoodMirror(rel);
  if (!root) return false;
  const file = path.join(root, rel);
  if (!existsSync(file)) throw new Error(`${rel} is missing from the private mirror at ${root}. Fix: bump case-data.lock to a mirror commit that has it, or set CASE_DATA_DIR to an up-to-date checkout.`);
  const { pathToFileURL } = await import("node:url");
  await import(/* @vite-ignore */ pathToFileURL(file).href);
  return true;
}

/**
 * Read a JSON data file from the private mirror (#131). Missing mirror: throws with the CASE_DATA_DIR fix, unless the
 * local escape hatch is set, in which case fallback is returned (the suite is excluded or skipped then).
 */
export function mirrorJson<T>(rel: string, fallback: T): T {
  const root = requireBlackwoodMirror(rel);
  if (!root) return fallback;
  const file = path.join(root, rel);
  if (!existsSync(file)) throw new Error(rel + " is missing from the private mirror at " + root + ". Fix: bump case-data.lock to a mirror commit that has it, or set CASE_DATA_DIR to an up-to-date checkout.");
  return JSON.parse(readFileSync(file, "utf8")) as T;
}
