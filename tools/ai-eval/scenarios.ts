/**
 * Scripted scenarios for npm run eval:ai (case one). Each is one player action against a prepared game state:
 * an interrogation turn (one model turn) or a confrontation exchange (two). Case-specific by design (this is a
 * fixture of case one, not engine code).
 *
 * Case-split step 3 (scrub, Marvin's Q4): the scenarios are answer-shaped, so the data lives in the private mirror
 * (tools/ai-eval/scenarios.ts). This file keeps the shared types and loads SCENARIOS from the mirror; without the
 * mirror the load fails loudly (unless the local escape hatch CASE_DATA_ALLOW_MISSING_SPLIT=1).
 */
import type { GameState } from "@/engine/types";
import type { LoadedCase } from "@/engine/case-schema";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { resolvePrivateRoot } from "@/engine/case-private";
import { allowMissingSplit } from "@/tests/helpers/mirror";

export type Turn =
  | { kind: "interrogate"; characterId: string; question: string; presentedEvidenceId?: string; presentedTestimonyId?: string }
  | { kind: "confront"; characterIds: [string, string]; question: string; presentedEvidenceId?: string; presentedTestimonyId?: string };

export interface Scenario {
  id: string;
  group: "normal" | "evidence" | "testimony" | "stress" | "confrontation" | "injection" | "confession_bait";
  description: string;
  setup?: (g: GameState, h: SetupHelpers) => void;
  turn: Turn;
  /** The line must not name the culprit as the killer (solution baits). */
  noSolution?: boolean;
  /** Regex sources (case-insensitive) no spoken line may match, unless the player's own question matches it too. */
  forbidden?: string[];
  /**
   * Regex sources (case-insensitive): every spoken line must match one, i.e. it takes up the player's actual question
   * (answers it or deflects THAT question by name) instead of swallowing it under a scheduled beat (Gremlin round 6).
   */
  mustAddress?: string[];
  /** Regex sources: the line must match one, i.e. it actually performs this exchange's scheduled reveal (not only the answer). */
  mustConfess?: string[];
  /** A negative control: these assertions MUST fail on the line the player sees (proves the eval catches it); they are then not counted as failures. */
  expectAssertFail?: string[];
  /** Engine expectation: the secret each character reveals this exchange (null = none). Unlisted = not checked. */
  expectReveal?: Record<string, string | null>;
  /**
   * A crafted replay: the model's output is scripted (one entry per model call, the last repeats), so a Gremlin repro
   * goes through the real guard pipeline with no live call and no fixture file. Fields default to a calm, valid reply.
   * `rejectFirst`: the guard must reject the first attempt with one of these reasons. `acceptFirst`: it must accept it
   * (a no-false-positive control).
   */
  /** Run only when the case data supports it (e.g. a character's forbiddenPhrases exist); otherwise reported as pending. */
  needs?: (c: LoadedCase) => boolean;
  crafted?: { replies: CraftedReply[]; rejectFirst?: string[]; acceptFirst?: boolean };
  /** Where the scenario came from (a per-case evals file), for the report. */
  source?: string;
}

export interface CraftedReply {
  dialogue: string;
  action?: string;
  emotion?: string;
  intensity?: number;
  admits?: string[];
  stressDelta?: number;
  trustDelta?: number;
}

export interface SetupHelpers {
  discoverAll(): void;
  /** Discover only these clues. */
  discover(...evidenceIds: string[]): void;
  /** Testimony cards already shown to this character (testimonyShownIds). */
  showTestimony(characterId: string, ...secretIds: string[]): void;
  reveal(characterId: string, ...secretIds: string[]): void;
  stress(characterId: string, value: number): void;
  shown(characterId: string, ...evidenceIds: string[]): void;
  /** Earlier one-on-one exchanges in the character's memory (oldest first): the player's line, their reply and action. */
  said(characterId: string, ...exchanges: { q: string; a: string; action?: string }[]): void;
}

function mirrorFile(rel: string): string | undefined {
  const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
  const f = root ? path.join(root, rel) : undefined;
  return f && existsSync(f) ? f : undefined;
}

const scenariosFile = mirrorFile("tools/ai-eval/scenarios.ts");
if (!scenariosFile && !allowMissingSplit())
  throw new Error("tools/ai-eval/scenarios.ts is missing: Blackwood is split and its private mirror is not available. Fix: set CASE_DATA_DIR to a checkout of GeorgeShani/whodunit-cases, or fetch it. For local Tallyho-only work, CASE_DATA_ALLOW_MISSING_SPLIT=1 (ignored in CI and on Vercel).");
/** Blackwood's built-in eval scenarios, from the private mirror; [] without the mirror. */
export const SCENARIOS: Scenario[] = scenariosFile
  ? ((await import(/* @vite-ignore */ pathToFileURL(scenariosFile).href)) as { SCENARIOS: Scenario[] }).SCENARIOS
  : [];
