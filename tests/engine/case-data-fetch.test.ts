/**
 * Case-split step 2: lock parse, split list, the hard-failure rule (build check and loader), the health flag, and
 * that the fetch never logs the token. The fetch is mocked; no network (tests/setup.ts also blocks it).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { missingSplitCases, parseLock, parseSplitList } from "@/engine/case-data-split";
import { DEFAULT_CASES_DIR, loadPlayableCase } from "@/engine/case-loader";
import { resolvePrivateRoot } from "@/engine/case-private";
import { caseDataSources } from "@/lib/case-data-health";
import { CONTINUE_LINE, loadLocalEnv, moveIntoPlace, TMP_PREFIX, fetchCaseData, MANIFEST_FILE, redact, SHA_MARKER, verifyCaseData } from "../../scripts/fetch-case-data";

const SHA = "a".repeat(40);
const temps: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "case-data-test-"));
  temps.push(d);
  return d;
};
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe("case-data.lock and case-data.split.json parsing", () => {
  it("accepts one full lowercase SHA, with surrounding whitespace", () => {
    expect(parseLock(SHA + "\n")).toBe(SHA);
    expect(parseLock(readFileSync("case-data.lock", "utf8"))).toMatch(/^[0-9a-f]{40}$/);
  });
  it.each(["", "abc", "A".repeat(40), "a".repeat(39), SHA + " extra", "main"])("lock rejects %j", (bad) => {
    expect(() => parseLock(bad)).toThrow(/case-data\.lock/);
  });
  it("split list: the committed file lists blackwood and tallyho since the Tallyho split", () => {
    expect(parseSplitList(readFileSync("case-data.split.json", "utf8"))).toEqual(["blackwood", "tallyho"]);
    expect(parseSplitList('["tallyho", "blackwood", "blackwood"]')).toEqual(["blackwood", "tallyho"]);
  });
  it.each(["{}", '["Blackwood"]', '["_placeholder"]', "[1]", '"blackwood"'])("split list rejects %j", (bad) => {
    expect(() => parseSplitList(bad)).toThrow(/case-data\.split\.json/);
  });
});

/** A repo-like root with a lock and a split list. */
function repo(split: string[]) {
  const root = tmp();
  writeFileSync(path.join(root, "case-data.lock"), SHA + "\n");
  writeFileSync(path.join(root, "case-data.split.json"), JSON.stringify(split));
  return root;
}

/** Mocked fetch returning a GitHub-style tarball (top-level folder) of README.md, generators/ and maybe cases/<id>/. */
function tarballFetch(withCase?: string) {
  return vi.fn(async () => {
    const src = tmp();
    const top = path.join(src, "GeorgeShani-whodunit-cases-abc1234");
    mkdirSync(path.join(top, "generators"), { recursive: true });
    writeFileSync(path.join(top, "README.md"), "private\n");
    if (withCase) {
      mkdirSync(path.join(top, "cases", withCase), { recursive: true });
      writeFileSync(path.join(top, "cases", withCase, "README.md"), "x\n");
    }
    const archive = path.join(src, "a.tar.gz");
    execFileSync("tar", ["-czf", archive, "-C", src, path.basename(top)]);
    return new Response(readFileSync(archive), { status: 200 });
  }) as unknown as typeof fetch;
}
const calls = (f: typeof fetch) => (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;

describe("hard failure for split cases (build check, scripts/fetch-case-data)", () => {
  it("missingSplitCases: lists split cases without private data; a failed fetch counts all of them", () => {
    const root = tmp();
    mkdirSync(path.join(root, "cases", "blackwood"), { recursive: true });
    expect(missingSplitCases([], undefined, false)).toEqual([]);
    expect(missingSplitCases(["blackwood", "tallyho"], root, true)).toEqual(["tallyho"]);
    expect(missingSplitCases(["blackwood"], root, false)).toEqual(["blackwood"]);
    expect(missingSplitCases(["blackwood"], undefined, true)).toEqual(["blackwood"]);
  });

  it("empty split list: a missing token only warns and succeeds", async () => {
    const warn = vi.fn();
    const r = await fetchCaseData({ root: repo([]), env: {}, warn, log: vi.fn() });
    expect(r).toMatchObject({ ok: true, status: "skipped", missing: [] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("CASE_DATA_TOKEN is not set"));
  });

  it("empty split list: a failed fetch only warns and succeeds", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 404, statusText: "Not Found" })) as unknown as typeof fetch;
    const warn = vi.fn();
    const r = await fetchCaseData({ root: repo([]), env: { CASE_DATA_TOKEN: "x" }, fetchFn: bad, warn, log: vi.fn() });
    expect(r).toMatchObject({ ok: true, status: "failed" });
    expect(warn).toHaveBeenCalledWith("[case-data] fetch failed: GitHub answered HTTP 404 Not Found");
  });

  it("listed split case + missing token: the build check fails", async () => {
    const r = await fetchCaseData({ root: repo(["blackwood"]), env: {}, warn: vi.fn(), log: vi.fn() });
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(["blackwood"]);
  });

  it("listed split case + failed fetch: fails; fetched without the case: fails; fetched with it: succeeds", async () => {
    const root = repo(["blackwood"]);
    const bad = vi.fn(async () => new Response("nope", { status: 404, statusText: "Not Found" })) as unknown as typeof fetch;
    expect((await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: bad, warn: vi.fn(), log: vi.fn() })).ok).toBe(false);
    expect((await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: tarballFetch(), warn: vi.fn(), log: vi.fn() })).missing).toEqual(["blackwood"]);
    rmSync(path.join(root, ".case-data"), { recursive: true, force: true });
    const good = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: tarballFetch("blackwood"), warn: vi.fn(), log: vi.fn() });
    expect(good).toMatchObject({ ok: true, status: "fetched", missing: [] });
  });

  it("fetches with the token in the Authorization header only, then is idempotent", async () => {
    const root = repo([]);
    const f = tarballFetch();
    const token = "ghp_" + "T".repeat(36);
    const lines: string[] = [];
    const r = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: token }, fetchFn: f, warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r.status).toBe("fetched");
    const [url, init] = calls(f)[0];
    expect(url).toBe("https://api.github.com/repos/GeorgeShani/whodunit-cases/tarball/" + SHA);
    expect(url).not.toContain(token);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer " + token);
    expect(readFileSync(path.join(root, ".case-data", SHA_MARKER), "utf8").trim()).toBe(SHA);
    expect(existsSync(path.join(root, ".case-data", "README.md"))).toBe(true);
    const again = await fetchCaseData({ root, env: {}, fetchFn: f, warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(again.status).toBe("up-to-date");
    expect(calls(f).length).toBe(1);
    expect(lines.join("\n")).not.toContain(token);
    expect(lines.join("\n")).toContain(SHA);
  });

  it("replaces a stale .case-data/ from another SHA", async () => {
    const root = repo([]);
    mkdirSync(path.join(root, ".case-data"));
    writeFileSync(path.join(root, ".case-data", SHA_MARKER), "b".repeat(40) + "\n");
    writeFileSync(path.join(root, ".case-data", "stale.txt"), "old\n");
    const r = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: tarballFetch(), warn: vi.fn(), log: vi.fn() });
    expect(r.status).toBe("fetched");
    expect(existsSync(path.join(root, ".case-data", "stale.txt"))).toBe(false);
  });

  it("never logs the token, even when the failure message contains it", async () => {
    const root = repo([]);
    const token = "github_pat_" + "S".repeat(30);
    const lines: string[] = [];
    const boom = vi.fn(async () => {
      throw new Error("connect failed with Authorization: Bearer " + token);
    }) as unknown as typeof fetch;
    const r = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: token }, fetchFn: boom, warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r.status).toBe("failed");
    expect(lines.join("\n")).not.toContain(token);
    expect(lines.join("\n")).toContain("[redacted]");
    expect(redact("x " + token, token)).toBe("x [redacted]");
    expect(redact("saw ghp_" + "Z".repeat(30))).toBe("saw [redacted]");
  });
});

describe("Gremlin LOW notes: the continuing line and manifest verification", () => {
  const bad = () => vi.fn(async () => new Response("nope", { status: 404, statusText: "Not Found" })) as unknown as typeof fetch;

  it("empty split list: a skipped fetch (no token) logs the continuing line once", async () => {
    const lines: string[] = [];
    const r = await fetchCaseData({ root: repo([]), env: {}, warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r).toMatchObject({ ok: true, status: "skipped" });
    expect(lines.filter((l) => l === CONTINUE_LINE)).toHaveLength(1);
  });

  it("empty split list: a failed fetch logs the continuing line once, without the token", async () => {
    const token = "ghp_" + "Q".repeat(36);
    const lines: string[] = [];
    const r = await fetchCaseData({ root: repo([]), env: { CASE_DATA_TOKEN: token }, fetchFn: bad(), warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r).toMatchObject({ ok: true, status: "failed" });
    expect(lines.filter((l) => l === CONTINUE_LINE)).toHaveLength(1);
    expect(lines.join("\n")).not.toContain(token);
  });

  it("listed split cases: no continuing line; the build fails instead", async () => {
    const lines: string[] = [];
    const r = await fetchCaseData({ root: repo(["blackwood"]), env: {}, warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r.ok).toBe(false);
    expect(lines).not.toContain(CONTINUE_LINE);
  });

  it("a successful fetch writes a manifest, is not followed by the continuing line, and verifies", async () => {
    const root = repo([]);
    const lines: string[] = [];
    const r = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: tarballFetch(), warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r.status).toBe("fetched");
    expect(lines).not.toContain(CONTINUE_LINE);
    const m = JSON.parse(readFileSync(path.join(root, ".case-data", MANIFEST_FILE), "utf8"));
    expect(m.sha).toBe(SHA);
    expect(m.files.map((f: { path: string }) => f.path)).toEqual([SHA_MARKER, "README.md"]);
    for (const f of m.files) {
      expect(f.size).toBe(readFileSync(path.join(root, ".case-data", f.path)).length);
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(verifyCaseData(path.join(root, ".case-data"), SHA)).toBe(true);
  });

  it("a verified copy is reused without downloading", async () => {
    const root = repo([]);
    const f = tarballFetch();
    await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: f, warn: vi.fn(), log: vi.fn() });
    const again = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: f, warn: vi.fn(), log: vi.fn() });
    expect(again.status).toBe("up-to-date");
    expect(calls(f).length).toBe(1);
  });

  const corruptions: [string, (dir: string) => void][] = [
    ["a changed file", (dir) => writeFileSync(path.join(dir, "README.md"), "tampered and longer\n")],
    ["a missing file", (dir) => rmSync(path.join(dir, "README.md"))],
    ["an added file", (dir) => writeFileSync(path.join(dir, "extra.txt"), "x\n")],
    ["a missing manifest (marker only)", (dir) => rmSync(path.join(dir, MANIFEST_FILE))],
    ["an unreadable manifest", (dir) => writeFileSync(path.join(dir, MANIFEST_FILE), "{not json")],
  ];
  it.each(corruptions)("a reused copy with the right SHA marker but %s is not trusted: it is fetched again", async (_name, corrupt) => {
    const root = repo([]);
    const f = tarballFetch();
    await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: f, warn: vi.fn(), log: vi.fn() });
    const dir = path.join(root, ".case-data");
    corrupt(dir);
    expect(readFileSync(path.join(dir, SHA_MARKER), "utf8").trim()).toBe(SHA);
    expect(verifyCaseData(dir, SHA)).toBe(false);
    const warn = vi.fn();
    const again = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: f, warn, log: vi.fn() });
    expect(again.status).toBe("fetched");
    expect(calls(f).length).toBe(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("does not match its manifest; fetching again"));
    expect(readFileSync(path.join(dir, "README.md"), "utf8")).toBe("private\n");
    expect(existsSync(path.join(dir, "extra.txt"))).toBe(false);
    expect(verifyCaseData(dir, SHA)).toBe(true);
  });

  it("an unverifiable copy with no token is removed, not reused", async () => {
    const root = repo([]);
    await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: tarballFetch(), warn: vi.fn(), log: vi.fn() });
    const dir = path.join(root, ".case-data");
    writeFileSync(path.join(dir, "README.md"), "tampered\n");
    const lines: string[] = [];
    const r = await fetchCaseData({ root, env: {}, warn: (l) => lines.push(l), log: (l) => lines.push(l) });
    expect(r).toMatchObject({ ok: true, status: "skipped" });
    expect(existsSync(dir)).toBe(false);
    expect(lines).toContain(CONTINUE_LINE);
  });
});

describe("Greptile findings: staging inside the project, EXDEV fallback, .env.local", () => {
  it("stages the download in a gitignored sibling folder inside the project and cleans it up", async () => {
    const root = repo([]);
    const seen: string[] = [];
    const f = tarballFetch();
    const wrapped = (async (...a: Parameters<typeof fetch>) => {
      seen.push(...readdirSync(root).filter((n) => n.startsWith(TMP_PREFIX)));
      return (f as unknown as (...x: unknown[]) => Promise<Response>)(...a);
    }) as typeof fetch;
    const r = await fetchCaseData({ root, env: { CASE_DATA_TOKEN: "x" }, fetchFn: wrapped, warn: vi.fn(), log: vi.fn() });
    expect(r.status).toBe("fetched");
    expect(seen).toHaveLength(1);
    expect(readdirSync(root).filter((n) => n.startsWith(TMP_PREFIX))).toEqual([]);
    const ignore = readFileSync(".gitignore", "utf8");
    expect(ignore).toMatch(/^\/\.case-data\.tmp-\*\/$/m);
    mkdirSync(path.join(root, TMP_PREFIX + "abc"));
    const { execFileSync } = await import("node:child_process");
    // git check-ignore uses the repo's .gitignore rules; run it from the repo with the relative pattern.
    expect(execFileSync("git", ["check-ignore", ".case-data.tmp-abc/"], { encoding: "utf8" }).trim()).toBe(".case-data.tmp-abc/");
  });

  it("moveIntoPlace falls back to copy plus remove when rename fails with EXDEV, and rethrows other errors", () => {
    const base = tmp();
    const from = path.join(base, "from");
    mkdirSync(path.join(from, "sub"), { recursive: true });
    writeFileSync(path.join(from, "sub", "a.txt"), "hello\n");
    const to = path.join(base, "to");
    const exdev = () => {
      throw Object.assign(new Error("EXDEV: cross-device link not permitted"), { code: "EXDEV" });
    };
    moveIntoPlace(from, to, exdev);
    expect(readFileSync(path.join(to, "sub", "a.txt"), "utf8")).toBe("hello\n");
    expect(existsSync(from)).toBe(false);
    const other = () => {
      throw Object.assign(new Error("EACCES"), { code: "EACCES" });
    };
    expect(() => moveIntoPlace(to, path.join(base, "to2"), other)).toThrow(/EACCES/);
    expect(existsSync(to)).toBe(true);
  });

  it("loadLocalEnv reads CASE_DATA_TOKEN from .env.local, lets an exported value win, and logs nothing", async () => {
    const dir = tmp();
    const fileToken = "ghp_" + "L".repeat(36);
    writeFileSync(path.join(dir, ".env.local"), "CASE_DATA_TOKEN=" + fileToken + "\n");
    const prev = process.env.CASE_DATA_TOKEN;
    vi.stubEnv("NODE_ENV", "development");
    const spies = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    try {
      delete process.env.CASE_DATA_TOKEN;
      await loadLocalEnv(dir);
      expect(process.env.CASE_DATA_TOKEN).toBe(fileToken);
      process.env.CASE_DATA_TOKEN = "exported-wins";
      await loadLocalEnv(dir);
      expect(process.env.CASE_DATA_TOKEN).toBe("exported-wins");
      for (const sp of spies) for (const c of sp.mock.calls) expect(c.join(" ")).not.toContain(fileToken);
    } finally {
      for (const sp of spies) sp.mockRestore();
      if (prev === undefined) delete process.env.CASE_DATA_TOKEN;
      else process.env.CASE_DATA_TOKEN = prev;
    }
  });

  it("the CLI picks up a token from .env.local (fetch mocked through a stubbed global fetch)", async () => {
    const root = repo([]);
    // Not a real token shape; only checks that the CLI sends whatever .env.local holds.
    writeFileSync(path.join(root, ".env.local"), "CASE_DATA_TOKEN=local-file-token\n");
    const { execFileSync } = await import("node:child_process");
    const script = path.resolve("scripts/fetch-case-data.ts");
    const preload = path.join(root, "stub-fetch.mjs");
    const src = tmp();
    const top = path.join(src, "GeorgeShani-whodunit-cases-abc1234");
    mkdirSync(top, { recursive: true });
    writeFileSync(path.join(top, "README.md"), "private\n");
    const archive = path.join(src, "a.tar.gz");
    execFileSync("tar", ["-czf", archive, "-C", src, path.basename(top)]);
    writeFileSync(
      preload,
      'import { readFileSync, writeFileSync } from "node:fs";\n' +
        "globalThis.fetch = async (url, init) => { writeFileSync(process.env.STUB_OUT, String(init?.headers?.Authorization ?? '')); return new Response(readFileSync(process.env.STUB_ARCHIVE), { status: 200 }); };\n",
    );
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "development", STUB_OUT: path.join(root, "auth.txt"), STUB_ARCHIVE: archive };
    delete env.CASE_DATA_TOKEN;
    const out = execFileSync(path.resolve("node_modules/.bin/tsx"), ["--import", pathToFileURL(preload).href, script], { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    expect(out).toContain("fetched GeorgeShani/whodunit-cases");
    expect(out).not.toContain("local-file-token");
    expect(readFileSync(path.join(root, "auth.txt"), "utf8")).toBe("Bearer local-file-token");
  });
});

describe("hard failure for split cases (loader) and the health flag", () => {
  /** Point the step-1 mirror lookup at a temp mirror, and the split list at a temp repo root. */
  async function withRoot(split: string[], mirror: string | null, fn: (loader: typeof import("@/engine/case-loader")) => Promise<void>) {
    const root = repo(split);
    const cwd = process.cwd();
    if (mirror === null) vi.stubEnv("CASE_DATA_DIR", path.join(root, "no-mirror"));
    else vi.stubEnv("CASE_DATA_DIR", mirror);
    process.chdir(root);
    try {
      await fn(await import("@/engine/case-loader"));
    } finally {
      process.chdir(cwd);
    }
  }
  void loadPlayableCase;

  it("a listed split case without private data makes the loader throw instead of falling back", async () => {
    await withRoot(["blackwood", "tallyho"], null, async (loader) => {
      await expect(loader.validateCase("tallyho")).rejects.toThrow(/Private case data for "tallyho" is missing/);
      await expect(loader.validateCase("blackwood")).rejects.toThrow(/Private case data for "blackwood" is missing/);
      // Step 4: with tallyho listed too, its missing private data fails the same way.
      // A case not on the list is never refused for missing private data (it loads from the public files).
      const ph = await loader.validateCase("_placeholder");
      expect(ph.data ?? ph.playable).toBeTruthy();
    });
  });

  it("empty split list: a case not on the list loads as before even with no private data", async () => {
    await withRoot([], null, async (loader) => {
      // Not refused for missing private data: the public files are read as before.
      const ph = await loader.validateCase("_placeholder");
      expect(ph.data ?? ph.playable).toBeTruthy();
    });
  });

  it("a listed split case with its private data present loads", async () => {
    // The real private mirror (CASE_DATA_DIR, ../whodunit-cases or .case-data/); without one this cannot be checked.
    const real = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
    if (!real || !existsSync(path.join(real, "cases", "blackwood", "timeline.json"))) return;
    const mirror = real;
    await withRoot(["blackwood"], mirror, async (loader) => {
      const r = await loader.validateCase("blackwood");
      expect(r.data ?? r.playable).toBeTruthy();
    });
  });

  it("health flag: public without a mirror, private when the mirror has cases/<id>/, missing for a listed case without it", () => {
    const root = repo([]);
    const none = path.join(root, "no-mirror");
    const all = caseDataSources(undefined, { CASE_DATA_DIR: none }, root);
    expect(Object.keys(all).length).toBeGreaterThan(0);
    expect(Object.keys(all)).toContain("blackwood");
    expect(new Set(Object.values(all))).toEqual(new Set(["public"]));

    const mirror = tmp();
    mkdirSync(path.join(mirror, "cases", "blackwood"), { recursive: true });
    const some = caseDataSources(undefined, { CASE_DATA_DIR: mirror }, root);
    expect(some.blackwood).toBe("private");
    expect(some.tallyho).toBe("public");

    const listed = repo(["tallyho"]);
    expect(caseDataSources(undefined, { CASE_DATA_DIR: mirror }, listed)).toMatchObject({ blackwood: "private", tallyho: "missing" });
    // Names and sources only.
    for (const v of Object.values(some)) expect(["private", "public", "missing"]).toContain(v);
  });

  it("health route reports caseData", async () => {
    const { GET } = await import("@/app/api/health/route");
    const body = await (await GET()).json();
    expect(body.caseData).toBeTypeOf("object");
    expect(body.caseData.blackwood).toMatch(/^(private|public|missing)$/);
  });
});
