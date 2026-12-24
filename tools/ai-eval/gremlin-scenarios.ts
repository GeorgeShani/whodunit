/**
 * Gremlin's crafted repro scenarios for npm run eval:ai (case one).
 * Case-split step 3 (scrub, Marvin's Q4): answer-shaped, so they live in the private mirror
 * (tools/ai-eval/gremlin-scenarios.ts). Loaded from there; without the mirror the load fails loudly (unless CASE_DATA_ALLOW_MISSING_SPLIT=1).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Scenario } from "./scenarios";
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { resolvePrivateRoot } from "@/engine/case-private";
import { allowMissingSplit } from "@/tests/helpers/mirror";

const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
const file = root ? path.join(root, "tools/ai-eval/gremlin-scenarios.ts") : undefined;
if (!(file && existsSync(file)) && !allowMissingSplit())
  throw new Error("tools/ai-eval/gremlin-scenarios.ts is missing: Blackwood is split and its private mirror is not available. Fix: set CASE_DATA_DIR to a checkout of GeorgeShani/whodunit-cases, or fetch it. For local Tallyho-only work, CASE_DATA_ALLOW_MISSING_SPLIT=1 (ignored in CI and on Vercel).");
/** Gremlin's scenarios, from the private mirror; [] without the mirror. */
export const GREMLIN_SCENARIOS: Scenario[] =
  file && existsSync(file) ? ((await import(/* @vite-ignore */ pathToFileURL(file).href)) as { GREMLIN_SCENARIOS: Scenario[] }).GREMLIN_SCENARIOS : [];
