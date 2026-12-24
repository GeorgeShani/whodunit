/**
 * #63: checks that need no private case solution, so they run on a clean checkout (and when a solution comes only
 * from CASE_SOLUTION_<ID>). Pure helper checks with explicit landmarks, plus handler checks on the committed
 * harbor-light fixture given a ship setting.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { handleConfront } from "@/ai/confront-handler";
import { handleInterrogate } from "@/ai/interrogate-handler";
import { resetGrokBreaker } from "@/ai/grok";
import {
  orderConfig,
  vagueTimeExamples,
  DEFAULT_VAGUE_RELATIVE,
  NEUTRAL_VAGUE_BEFORE,
  NEUTRAL_VAGUE_RELATIVE,
} from "@/ai/order-check";
import { loadCase } from "@/engine/case-loader";
import type { LoadedCase } from "@/engine/case-schema";
import type { OrderLandmark } from "@/engine/presentation";
import { createInitialGameState } from "@/engine/game-state";
import { encodeStateToken } from "@/engine/state-token";
import { r7Verdict } from "../helpers/r7-guard";
import { FIXTURES_DIR } from "../helpers/fixture";
import { TEST_ENV } from "../helpers/grok-mock";

const BLACKWOOD_FLAVOUR =
  /\b(?:manor|butler|candlestick|library|Blackwood|Lord Blackwood)\b|the hall|the old house|rooms of the house|\bthe house\b|lights went out|(?:till|lit|after) the candles|before the lights|the candles/;

function assertNeutral(line: string, label: string) {
  expect(line, label + ": " + line).not.toMatch(BLACKWOOD_FLAVOUR);
}

const lm = (id: string, label: string): OrderLandmark => ({ id, label, say: [label], fact: [label] });

/** Pure helper checks: no case solution needed, so they run on a clean checkout. */
describe("vague time examples without private data (#63, Greptile review)", () => {
  it("an empty landmark list turns landmarks off and gets event-free examples", () => {
    const ex = vagueTimeExamples(orderConfig({ orderLandmarks: [] }));
    expect(ex).toEqual({ relative: NEUTRAL_VAGUE_RELATIVE, vague: NEUTRAL_VAGUE_BEFORE });
    assertNeutral(ex.relative, "empty relative");
    assertNeutral(ex.vague, "empty vague");
  });
  it("a case's own landmarks are used when no speaker context is given", () => {
    const cfg = orderConfig({ orderLandmarks: [lm("a", "the bell rings"), lm("b", "the tide turns")] });
    expect(vagueTimeExamples(cfg)).toEqual({ relative: "a couple of minutes after the bell rings", vague: "before the tide turns" });
  });
});

/** Handler checks on the committed harbor-light fixture with a ship setting, so they run without private data. */
describe("a second case with a ship setting drops first-case flavour in the handlers (#63)", () => {
  let hl: LoadedCase;
  beforeAll(async () => {
    hl = { ...(await loadCase("harbor-light", FIXTURES_DIR)), setting: { site: "the ship", household: "the passengers" } } as LoadedCase;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetGrokBreaker();
  });

  it("the confront handler returns the ship unknown-character line", async () => {
    const r = await handleConfront(
      { caseId: "harbor-light", characterIds: ["nobody", "ghost"], question: "Who are you?" },
      { caseData: hl, env: TEST_ENV },
    );
    expect(r.status).toBe(404);
    expect(r.body.line).toBe("You glance around the ship. There's nobody here by that name.");
    assertNeutral(r.body.line ?? "", "harbor-light unknown");
  });

  it("the interrogate handler's model-down line is case-neutral", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "oops" }), { status: 500, headers: { "content-type": "application/json" } })),
    );
    const id = hl.characters[0]!.id;
    const token = encodeStateToken(createInitialGameState(hl), TEST_ENV);
    const r = await handleInterrogate(
      { caseId: "harbor-light", characterId: id, question: "Where were you?", stateToken: token },
      { caseData: hl, env: TEST_ENV },
    );
    expect(r.status).toBe(503);
    assertNeutral(r.body.unavailable?.line ?? "", "harbor-light interrogate down");
  });

  it("the confront handler's model-down line is case-neutral", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "oops" }), { status: 500, headers: { "content-type": "application/json" } })),
    );
    const [a, b] = hl.characters.map((x) => x.id);
    const token = encodeStateToken(createInitialGameState(hl), TEST_ENV);
    const r = await handleConfront(
      { caseId: "harbor-light", characterIds: [a, b], question: "Which of you heard the storm?", stateToken: token },
      { caseData: hl, env: TEST_ENV },
    );
    expect(r.status).toBe(503);
    assertNeutral(r.body.unavailable?.line ?? r.body.line ?? "", "harbor-light confront down");
  });

  it("guard retry notes on a case with no setting keep the default wording", () => {
    const v = r7Verdict(hl, hl.characters[0]!.id, "I was in the galley at seventeen minutes past eight.");
    expect(v?.reason, v?.note).toBe("unknown_time");
    expect(v!.note).toContain(DEFAULT_VAGUE_RELATIVE);
  });
});
