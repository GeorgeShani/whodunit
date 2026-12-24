/**
 * Case-split step 2: fetch the private companion repo GeorgeShani/whodunit-cases at the commit pinned in
 * case-data.lock into .case-data/ (gitignored). Runs in `prebuild` (after sync:assets).
 *
 *  - Auth: CASE_DATA_TOKEN (read-only), sent as an Authorization header to the GitHub tarball API over HTTPS.
 *    The token is never put in a URL and never printed; any log line has it redacted.
 *  - Idempotent: if .case-data/ is at the pinned SHA and matches the manifest written at unpack time (every file's
 *    path, size and SHA-256), nothing is downloaded. A copy that fails verification is removed and fetched again.
 *  - After a failed or skipped fetch while the split list is empty, logs
 *    "[case-data] continuing with public case data (no split cases)".
 *  - Failure policy (Marvin's rule): if any case in case-data.split.json lacks its private data afterwards, exit 1
 *    (the build fails). While that list is empty, a missing token or a failed fetch only logs a warning.
 *
 *   npx tsx scripts/fetch-case-data.ts
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { LOCK_FILE, missingSplitCases, parseLock, readSplitList } from "../engine/case-data-split";

export const CASE_DATA_REPO = "GeorgeShani/whodunit-cases";
export const TOKEN_ENV = "CASE_DATA_TOKEN";
export const OUT_DIR = ".case-data";
export const SHA_MARKER = ".case-data-sha";
export const TMP_PREFIX = ".case-data.tmp-";

/**
 * Move the unpacked dir into place. Both are inside the project, so this is normally a same-filesystem rename; if the
 * rename still fails with EXDEV (different filesystems), copy and then remove the source.
 */
export function moveIntoPlace(from: string, to: string, rename: (a: string, b: string) => void = renameSync): void {
  try {
    rename(from, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
    cpSync(from, to, { recursive: true });
    rmSync(from, { recursive: true, force: true });
  }
}

/**
 * Load .env.local / .env like next dev and next build do, so a CASE_DATA_TOKEN kept in .env.local is seen by
 * predev / prebuild, which run before Next loads env files. An already-set variable wins. Values are never logged.
 */
export async function loadLocalEnv(dir = process.cwd()): Promise<void> {
  try {
    const mod = (await import("@next/env")) as { loadEnvConfig?: (d: string, dev: boolean, log: { info: () => void; error: (...a: unknown[]) => void }) => unknown; default?: { loadEnvConfig?: unknown } };
    const load = mod.loadEnvConfig ?? (mod.default?.loadEnvConfig as typeof mod.loadEnvConfig);
    // A parent process that already loaded env files (next, vitest) marks __NEXT_PROCESSED_ENV; clear it so this
    // standalone script still reads the files in its own directory.
    delete process.env.__NEXT_PROCESSED_ENV;
    load?.(dir, process.env.NODE_ENV !== "production", { info: () => {}, error: () => {} });
  } catch {
    /* @next/env unavailable: use the process environment as is */
  }
}

export const MANIFEST_FILE = ".case-data-manifest.json";
export const CONTINUE_LINE = "[case-data] continuing with public case data (no split cases)";

interface ManifestEntry {
  path: string;
  size: number;
  sha256: string;
}
interface Manifest {
  sha: string;
  files: ManifestEntry[];
}

/** Every file under dir (relative POSIX paths, sorted), except the manifest itself. */
function listFiles(dir: string, rel = ""): string[] {
  const out: string[] = [];
  for (const name of readdirSync(path.join(dir, rel))) {
    const r = rel ? rel + "/" + name : name;
    const st = lstatSync(path.join(dir, r));
    if (st.isDirectory()) out.push(...listFiles(dir, r));
    else if (r !== MANIFEST_FILE) out.push(r);
  }
  return out.sort();
}

function entry(dir: string, rel: string): ManifestEntry {
  const buf = readFileSync(path.join(dir, rel));
  return { path: rel, size: buf.length, sha256: createHash("sha256").update(buf).digest("hex") };
}

/** Written at unpack time: the pinned SHA plus every file's path, size and SHA-256. */
export function writeManifest(dir: string, sha: string): void {
  const manifest: Manifest = { sha, files: listFiles(dir).map((f) => entry(dir, f)) };
  writeFileSync(path.join(dir, MANIFEST_FILE), JSON.stringify(manifest, null, 1) + "\n");
}

/**
 * True only when dir holds the pinned SHA marker, a manifest for that SHA, and exactly the listed files with the
 * listed sizes and hashes (nothing missing, changed or added). A reused or partial .case-data/ fails this.
 */
export function verifyCaseData(dir: string, sha: string): boolean {
  try {
    if (readFileSync(path.join(dir, SHA_MARKER), "utf8").trim() !== sha) return false;
    const m = JSON.parse(readFileSync(path.join(dir, MANIFEST_FILE), "utf8")) as Manifest;
    if (m.sha !== sha || !Array.isArray(m.files)) return false;
    const actual = listFiles(dir);
    if (actual.length !== m.files.length) return false;
    const listed = [...m.files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    return listed.every((e, i) => {
      if (e.path !== actual[i] || !lstatSync(path.join(dir, e.path)).isFile()) return false;
      const a = entry(dir, e.path);
      return a.size === e.size && a.sha256 === e.sha256;
    });
  } catch {
    return false;
  }
}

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
    else if (!fetchOk && splitIds.length === 0 && (status === "failed" || status === "skipped")) log(CONTINUE_LINE);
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
  if (existsSync(out)) {
    if (verifyCaseData(out, sha)) {
      log(`[case-data] .case-data/ already at ${sha} and matches its manifest; nothing to fetch`);
      return finish(true, "up-to-date", sha, true);
    }
    // The SHA marker alone is not trusted: a reused, partial or edited copy is removed and fetched again.
    if (existsSync(marker) && readFileSync(marker, "utf8").trim() === sha) {
      warn(`[case-data] .case-data/ is marked ${sha} but does not match its manifest; fetching again`);
    }
    rmSync(out, { recursive: true, force: true });
  }

  if (!token) {
    warn(`[case-data] ${TOKEN_ENV} is not set; private case data not fetched (pinned ${sha})`);
    return finish(true, "skipped", sha, false);
  }

  const url = `https://api.github.com/repos/${CASE_DATA_REPO}/tarball/${sha}`;
  // Staged inside the project (gitignored /.case-data.tmp-*/) so the final rename stays on one filesystem.
  const tmp = mkdtempSync(path.join(root, TMP_PREFIX));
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
    writeManifest(staged, sha);
    rmSync(out, { recursive: true, force: true });
    moveIntoPlace(staged, out);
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
  loadLocalEnv().then(() => fetchCaseData()).then((r) => {
    if (!r.ok) process.exit(1);
  });
}
