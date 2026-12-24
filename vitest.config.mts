import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("./", import.meta.url));

/** Files that skip Blackwood themselves so fixture / Tallyho tests still run. */
const MANUAL_SOLUTION_SKIP = new Set([
  "tests/engine/solution-env.test.ts",
  "tests/engine/progression-validation.test.ts",
  "tests/engine/output-guard.test.ts",
  "tests/ai/accomplice-guard.test.ts",
  "tests/tooling/smoke-run.test.ts",
  "tests/lib/case-art.test.ts",
  "tests/cases/case-loader.test.ts",
  "tests/cases/presentation.test.ts",
  "tests/lib/case-unlock.test.ts",
  "tests/engine/case-agnostic.test.ts",
  "tests/components/low-leftovers.test.ts",
]);

function envName(caseId: string): string {
  return `CASE_SOLUTION_${caseId.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "").toUpperCase()}`;
}

function hasLocalOrEnvSolution(caseId: string): boolean {
  if (existsSync(path.join(root, "cases", caseId, "solution.json"))) return true;
  const raw = process.env[envName(caseId)];
  return !!raw && raw.trim() !== "";
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

/** Case-split step 3: split cases (case-data.split.json) whose private mirror data is not available. */
function splitCasesWithoutMirror(): string[] {
  let split: unknown = [];
  try {
    split = JSON.parse(readFileSync(path.join(root, "case-data.split.json"), "utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(split)) return [];
  const pointed = process.env.CASE_DATA_DIR?.trim();
  const candidates = pointed ? [path.resolve(pointed)] : [path.resolve(root, "..", "whodunit-cases"), path.join(root, ".case-data")];
  return (split as string[]).filter((id) => !candidates.some((c) => existsSync(path.join(c, "cases", id))));
}

function missingSolutionExcludes(): string[] {
  // Marvin (Greptile P2): once a case is split, missing private data or a missing solution fails loudly, never skips.
  // CASE_DATA_ALLOW_MISSING_SPLIT=1 is the explicit local escape hatch; it is ignored in CI and on Vercel.
  const allowMissing = process.env.CASE_DATA_ALLOW_MISSING_SPLIT === "1" && !process.env.CI && !process.env.VERCEL;
  if (splitCasesWithoutMirror().length && !allowMissing) return [];
  const missing: string[] = [...splitCasesWithoutMirror()];
  let splitNow: string[] = [];
  try {
    splitNow = JSON.parse(readFileSync(path.join(root, "case-data.split.json"), "utf8"));
  } catch {}
  const blackwoodSplit = Array.isArray(splitNow) && splitNow.includes("blackwood");
  if (!hasLocalOrEnvSolution("blackwood") && !missing.includes("blackwood") && (!blackwoodSplit || allowMissing)) missing.push("blackwood");
  // Greptile P2 (#134): a split Tallyho is missing only when its mirror data is absent (already in missing under the escape hatch);
  // with a complete mirror its solution comes from the mirror, so mirror-backed tests must run.
  const tallyhoSplit = Array.isArray(splitNow) && splitNow.includes("tallyho");
  if (!hasLocalOrEnvSolution("tallyho") && !missing.includes("tallyho") && (!tallyhoSplit || allowMissing)) missing.push("tallyho");
  if (!missing.length) return [];
  const re = new RegExp(`load(?:Playable)?Case\\(\\s*["'](?:${missing.join("|")})["']`);
  const excludes: string[] = [];
  const testsDir = path.join(root, "tests");
  if (!existsSync(testsDir)) return [];
  for (const abs of walk(testsDir)) {
    const rel = path.relative(root, abs).replaceAll("\\", "/");
    if (MANUAL_SOLUTION_SKIP.has(rel)) continue;
    // LOW (Gremlin r23): under the local escape hatch, blackwood.test.ts runs and reports itself as skipped instead of being dropped.
    if (allowMissing && rel === "tests/cases/blackwood.test.ts") continue;
    const src = readFileSync(abs, "utf8");
    if (re.test(src)) excludes.push(rel);
  }
  return excludes;
}

export default defineConfig({
  resolve: {
    alias: { "@": root },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/cypress/**",
      "**/.{idea,git,cache,output,temp}/**",
      "**/{karma,rollup,webpack,vite,vitest,jest,ava,cypress,playwright,protractor,puppeteer,eslint}.config.*",
      ...missingSolutionExcludes(),
    ],
  },
});
