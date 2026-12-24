/**
 * Case-split step 2: lock parse, split list, the hard-failure rule (build check and loader), the health flag, and
 * that the fetch never logs the token. The fetch is mocked; no network (tests/setup.ts also blocks it).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { missingSplitCases, parseLock, parseSplitList } from "@/engine/case-data-split";
import { loadPlayableCase } from "@/engine/case-loader";
import { caseDataSources } from "@/lib/case-data-health";
import { fetchCaseData, redact, SHA_MARKER } from "../../scripts/fetch-case-data";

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
  it("split list: the committed file is an empty array today", () => {
    expect(parseSplitList(readFileSync("case-data.split.json", "utf8"))).toEqual([]);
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
    await withRoot(["blackwood"], null, async (loader) => {
      await expect(loader.validateCase("blackwood")).rejects.toThrow(/Private case data for "blackwood" is missing/);
      // A case not on the list still loads from the public files.
      expect((await loader.validateCase("tallyho")).data ?? (await loader.validateCase("tallyho")).playable).toBeTruthy();
    });
  });

  it("empty split list: cases load as before even with no private data", async () => {
    await withRoot([], null, async (loader) => {
      const r = await loader.validateCase("blackwood");
      expect(r.data ?? r.playable).toBeTruthy();
    });
  });

  it("a listed split case with its private data present loads", async () => {
    const mirror = tmp();
    mkdirSync(path.join(mirror, "cases", "blackwood"), { recursive: true });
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
