/**
 * Case-split step 2: fetch the private companion repo GeorgeShani/whodunit-cases at the commit pinned in
 * case-data.lock into .case-data/ (gitignored). Runs in `prebuild` (after sync:assets).
 *
 *  - Auth: CASE_DATA_TOKEN (read-only), sent as an Authorization header to the GitHub tarball API over HTTPS.
 *    The token is never put in a URL and never printed; any log line has it redacted.
 *  - Idempotent: if .case-data/.case-data-sha already equals the pinned SHA, nothing is downloaded.
 *  - Failure policy (Marvin's rule): if any case in case-data.split.json lacks its private data afterwards, exit 1
 *    (the build fails). While that list is empty, a missing token or a failed fetch only logs a warning.
 *
 *   npx tsx scripts/fetch-case-data.ts
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { LOCK_FILE, missingSplitCases, parseLock, readSplitList } from "../engine/case-data-split";

export const CASE_DATA_REPO = "GeorgeShani/whodunit-cases";
export const TOKEN_ENV = "CASE_DATA_TOKEN";
export const OUT_DIR = ".case-data";
export const SHA_MARKER = ".case-data-sha";

export interface FetchDeps {
  root?: string;
  env?: NodeJS.Dict<string>;
  fetchFn?: typeof fetch;
  log?: (line: string) => void;
  warn?: (line: string) => void;
  /** Extract a .tar.gz into dir (default: system tar). */
  extract?: (archive: string, dir: string) => void;
}

export interface FetchResult {
  ok: boolean;
  status: "fetched" | "up-to-date" | "skipped" | "failed";
  sha?: string;
  missing: string[];
}

/** Remove the token (and anything that looks like a GitHub token) from a message before logging. */
export function redact(message: string, token?: string): string {
  let m = message;
  if (token) m = m.split(token).join("[redacted]");
  return m.replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]{8,}/g, "[redacted]");
}

function defaultExtract(archive: string, dir: string): void {
  execFileSync("tar", ["-xzf", archive, "-C", dir, "--strip-components=1"], { stdio: ["ignore", "ignore", "pipe"] });
}

export async function fetchCaseData(deps: FetchDeps = {}): Promise<FetchResult> {
  const root = deps.root ?? process.cwd();
  const env = deps.env ?? process.env;
  const fetchFn = deps.fetchFn ?? fetch;
  const log = deps.log ?? ((l: string) => console.log(l));
  const warn = deps.warn ?? ((l: string) => console.warn(l));
  const extract = deps.extract ?? defaultExtract;
  const out = path.join(root, OUT_DIR);
  const token = env[TOKEN_ENV]?.trim() || undefined;
  const splitIds = readSplitList(root);

  const finish = (ok: boolean, status: FetchResult["status"], sha: string | undefined, fetchOk: boolean): FetchResult => {
    const missing = missingSplitCases(splitIds, existsSync(out) ? out : undefined, fetchOk);
    if (missing.length) warn(`[case-data] ERROR: private data missing for split case(s): ${missing.join(", ")}`);
    return { ok: ok && missing.length === 0, status, sha, missing };
  };

  let sha: string;
  try {
    sha = parseLock(readFileSync(path.join(root, LOCK_FILE), "utf8"));
  } catch (e) {
    warn(`[case-data] ${(e as Error).message}`);
    return finish(false, "failed", undefined, false);
  }

  const marker = path.join(out, SHA_MARKER);
  if (existsSync(marker) && readFileSync(marker, "utf8").trim() === sha) {
    log(`[case-data] .case-data/ already at ${sha}; nothing to fetch`);
    return finish(true, "up-to-date", sha, true);
  }

  if (!token) {
    warn(`[case-data] ${TOKEN_ENV} is not set; private case data not fetched (pinned ${sha})`);
    return finish(true, "skipped", sha, false);
  }

  const url = `https://api.github.com/repos/${CASE_DATA_REPO}/tarball/${sha}`;
  const tmp = mkdtempSync(path.join(tmpdir(), "case-data-"));
  try {
    log(`[case-data] fetching ${CASE_DATA_REPO} at ${sha}`);
    const res = await fetchFn(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "whodunit-case-data-fetch" },
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`GitHub answered HTTP ${res.status} ${res.statusText}`.trim());
    const archive = path.join(tmp, "data.tar.gz");
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
    const staged = path.join(tmp, "unpacked");
    mkdirSync(staged);
    extract(archive, staged);
    writeFileSync(path.join(staged, SHA_MARKER), sha + "\n");
    rmSync(out, { recursive: true, force: true });
    renameSync(staged, out);
    log(`[case-data] fetched ${CASE_DATA_REPO} at ${sha} into ${OUT_DIR}/`);
    return finish(true, "fetched", sha, true);
  } catch (e) {
    // A stale copy from another SHA must not be mistaken for the pinned data.
    rmSync(out, { recursive: true, force: true });
    warn(`[case-data] fetch failed: ${redact((e as Error).message, token)}`);
    return finish(true, "failed", sha, false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  fetchCaseData().then((r) => {
    if (!r.ok) process.exit(1);
  });
}
