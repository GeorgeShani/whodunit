/**
 * npm run audit:prompts [-- --cases-dir <dir>] [--case <id>] [--out <file>] [--check]
 * Writes PROMPT_SURFACE.md into the private mirror (docs/PROMPT_SURFACE.md there; the surface names the culprit)
 * and exits 1 if any culprit prompt holds unrevealed core-guilt content.
 * --check: do not write the file, only fail on problems.
 */
import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadCase, DEFAULT_CASES_DIR } from "../engine/case-loader";
import { resolvePrivateRoot } from "../engine/case-private";
import { auditCase, renderSurface } from "../tools/prompt-audit";

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const casesDir = path.resolve(opt("--cases-dir") ?? "cases");
const ids = opt("--case") ? [opt("--case")!] : (await readdir(casesDir, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name);
const results = [];
for (const id of ids) results.push(auditCase(await loadCase(id, casesDir)));
// Case-split step 3: the prompt surface names the culprit, so it is written to the private mirror, never to public docs.
const mirrorRoot = resolvePrivateRoot(path.resolve(casesDir), DEFAULT_CASES_DIR);
if (!opt("--out") && !args.includes("--check") && !mirrorRoot) {
  console.error("audit:prompts: no private mirror found; set CASE_DATA_DIR (or fetch the private case data) or pass --out <file> / --check");
  process.exit(1);
}
const outFile = path.resolve(opt("--out") ?? path.join(mirrorRoot ?? ".", "docs/PROMPT_SURFACE.md"));
if (!args.includes("--check")) await writeFile(outFile, renderSurface(results) + "\n");
let bad = 0;
for (const r of results) {
  const culprit = r.rows.filter((x) => x.characterId === r.murdererId);
  console.log(`${r.caseId}: ${r.rows.length} prompts, culprit ${r.murdererId} (${culprit.length} prompts, ${Math.min(...culprit.map((x) => x.facts.length))}-${Math.max(...culprit.map((x) => x.facts.length))} facts), core secrets ${r.coreSecretIds.join(", ") || "none"}, ${r.failures.length} problems`);
  for (const f of r.failures) console.log(`  FAIL ${f.characterId} [${f.state}]: ${f.problem}`);
  bad += r.failures.length;
}
if (!args.includes("--check")) console.log(`wrote ${path.relative(process.cwd(), outFile)}`);
process.exit(bad ? 1 : 0);
