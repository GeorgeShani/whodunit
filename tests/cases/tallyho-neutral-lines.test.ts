/**
 * #63: leftover first-case (Blackwood) flavour in engine, AI and UI lines must not appear when Tallyho is the case.
 * Defaults without a setting keep today's exact wording (goldens pin the first case).
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { confrontUnknownLine, handleConfront } from "@/ai/confront-handler";
import { handleInterrogate } from "@/ai/interrogate-handler";
import { resetGrokBreaker } from "@/ai/grok";
import {
  confrontDownLine,
  downLineFor,
  modelDownLine,
  stillDownLine,
  unavailable,
} from "@/ai/model-down";
import {
  orderConfig,
  orderRule,
  vagueTimeExamples,
  DEFAULT_VAGUE_BEFORE,
  DEFAULT_VAGUE_RELATIVE,
} from "@/ai/order-check";
import { settingOf, themeStyle } from "@/engine/presentation";
import { loadCase } from "@/engine/case-loader";
import type { LoadedCase } from "@/engine/case-schema";
import { createInitialGameState } from "@/engine/game-state";
import { encodeStateToken } from "@/engine/state-token";
import { EMOTIONS } from "@/components/effects/emotion-map";
import { r7Verdict } from "../helpers/r7-guard";
import { TEST_ENV } from "../helpers/grok-mock";
import { hasLocalOrEnvSolution } from "../helpers/has-solution";

// The local gitignored file, or the supported CASE_SOLUTION_TALLYHO env path.
// Step 4: the solution lives in the private mirror.
const HAS_SOLUTION = hasLocalOrEnvSolution("tallyho");

/** First-case flavour that must not appear on a Tallyho path. "storm" is shared and not banned. */
const BLACKWOOD_FLAVOUR =
  /\b(?:manor|butler|candlestick|library|Blackwood|Lord Blackwood)\b|the hall|the old house|rooms of the house|\bthe house\b|lights went out|(?:till|lit|after) the candles|before the lights|the candles/;

function assertNeutral(line: string, label: string) {
  expect(line, label + ": " + line).not.toMatch(BLACKWOOD_FLAVOUR);
}

describe("defaults keep the first-case wording (#63)", () => {
  it("model-down house and hall lines are unchanged when no setting is passed", () => {
    expect(stillDownLine("quiet")).toContain("rooms of the house");
    expect(confrontDownLine("busy", "Archibald Crane", "Victoria Blackwood")).toBe(
      "Thunder rolls through the hall and Archibald Crane and Victoria Blackwood both lose the thread. Nobody caught a word. Put it to them again, detective.",
    );
    expect(confrontUnknownLine()).toBe("You glance around the hall. There's nobody here by that name.");
  });
  it("vague time examples stay exact on the default order list", () => {
    expect(vagueTimeExamples(orderConfig(undefined))).toEqual({
      relative: DEFAULT_VAGUE_RELATIVE,
      vague: DEFAULT_VAGUE_BEFORE,
    });
    expect(DEFAULT_VAGUE_RELATIVE).toBe("a couple of minutes after the candles");
    expect(DEFAULT_VAGUE_BEFORE).toBe("before the lights went out");
    expect(orderRule(orderConfig(undefined))).toContain("from after the lights went out till the candles");
  });
  it("the shocked badge uses the theme accent token", () => {
    expect(EMOTIONS.shocked.badge).toBe("bg-accent");
  });
});

describe.skipIf(!HAS_SOLUTION)("Tallyho paths drop first-case flavour (#63)", () => {
  let c: LoadedCase;
  beforeAll(async () => {
    c = await loadCase("tallyho");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetGrokBreaker();
  });

  const setting = () => settingOf(c);

  it("model-down, still-down and confront-down lines use the ship, not the house or hall", () => {
    const site = setting();
    expect(site?.site).toBe("the ship");
    for (const kind of ["busy", "quiet"] as const) {
      for (let seed = 0; seed < 4; seed++) {
        assertNeutral(modelDownLine(kind, "Captain Horatio Bilge", seed, undefined, site), `${kind}@${seed}`);
        assertNeutral(unavailable(kind, "Captain Horatio Bilge", seed, undefined, site).line, `unavailable ${kind}@${seed}`);
      }
    }
    for (const kind of ["busy", "quiet"] as const) {
      assertNeutral(stillDownLine(kind, site), `still ${kind}`);
      assertNeutral(confrontDownLine(kind, "Captain Horatio Bilge", "Dame Gherkina Piccalilli-Pratt", site), `confront ${kind}`);
      const down = unavailable(kind, "Captain Horatio Bilge", 0, undefined, site);
      assertNeutral(downLineFor(down, true, site), `retry ${kind}`);
    }
    expect(stillDownLine("quiet", site)).toContain("rooms of the ship");
    expect(confrontDownLine("busy", "Captain Horatio Bilge", "Dame Gherkina Piccalilli-Pratt", site)).toContain(
      "Thunder rolls through the ship",
    );
  });

  it("unknown-character confront copy glances around the ship", () => {
    const line = confrontUnknownLine(setting());
    expect(line).toBe("You glance around the ship. There's nobody here by that name.");
    assertNeutral(line, "confrontUnknownLine");
  });

  it("the confront handler returns the ship unknown-character line", async () => {
    const r = await handleConfront(
      { caseId: "tallyho", characterIds: ["nobody", "ghost"], question: "Who are you?" },
      { caseData: c, env: TEST_ENV },
    );
    expect(r.status).toBe(404);
    expect(r.body.error).toBe("unknown_character");
    expect(r.body.line).toBe("You glance around the ship. There's nobody here by that name.");
    assertNeutral(r.body.line ?? "", "handleConfront unknown");
  });

  it("the interrogate handler's model-down line is case-neutral", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "oops" }), { status: 500, headers: { "content-type": "application/json" } })),
    );
    const token = encodeStateToken(createInitialGameState(c), TEST_ENV);
    const r = await handleInterrogate(
      { caseId: "tallyho", characterId: "bilge", question: "Where were you when the squall hit?", stateToken: token },
      { caseData: c, env: TEST_ENV },
    );
    expect(r.status).toBe(503);
    const line = r.body.unavailable?.line ?? "";
    expect(line).toContain("Captain Horatio Bilge");
    assertNeutral(line, "handleInterrogate down");
  });

  it("the confront handler's model-down line is case-neutral", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "oops" }), { status: 500, headers: { "content-type": "application/json" } })),
    );
    const token = encodeStateToken(createInitialGameState(c), TEST_ENV);
    const r = await handleConfront(
      { caseId: "tallyho", characterIds: ["bilge", "gherkina"], question: "Which of you heard the squall?", stateToken: token },
      { caseData: c, env: TEST_ENV },
    );
    expect(r.status).toBe(503);
    const line = r.body.unavailable?.line ?? r.body.line ?? "";
    assertNeutral(line, "handleConfront down");
    expect(line).toMatch(/Thunder rolls through the ship|The old ship creaks|search the rooms of the ship|notebook/);
  });

  it("order-rule and vague-time examples use Tallyho landmarks, not candles or lights", () => {
    const cfg = orderConfig(c);
    const rule = orderRule(cfg);
    const ex = vagueTimeExamples(cfg);
    assertNeutral(rule, "orderRule");
    assertNeutral(ex.relative, "vague relative");
    assertNeutral(ex.vague, "vague before");
    expect(ex.relative).toBe("a couple of minutes after the Commodore goes to polish his Speech");
    expect(ex.vague).toBe("before the squall hits (the ship heels to starboard)");
    expect(rule).not.toContain("lights went out");
    expect(rule).not.toContain("candles");
  });

  it("guard unknown_time and event_time retry notes use Tallyho landmark examples", () => {
    const unknown = r7Verdict(c, "bilge", "I was in the galley at seventeen minutes past eight, detective.");
    expect(unknown?.reason, unknown?.note).toBe("unknown_time");
    assertNeutral(unknown!.note, "unknown_time note");
    // Bilge does not know the first landmark, so his note names the first landmark he does know.
    expect(unknown!.note).not.toContain("the Commodore goes to polish his Speech");
    expect(unknown!.note).toContain("a couple of minutes after the squall hits (the ship heels to starboard)");

    const ev = r7Verdict(c, "bilge", "The squall hits at 22:38.");
    expect(ev?.reason, ev?.note).toBe("event_time");
    assertNeutral(ev!.note, "event_time note");
    expect(ev!.note).toContain("before the Great Lurch (the big wave; the ship swings over to port)");

    // A speaker who knows the first landmark still gets it.
    const known = r7Verdict(c, "gherkina", "I was in the galley at seventeen minutes past eight, detective.");
    expect(known?.reason, known?.note).toBe("unknown_time");
    expect(known!.note).toContain("a couple of minutes after the Commodore goes to polish his Speech");
  });
});

describe("Tallyho colours drop the first-case purples (#63)", () => {
  it("the purple washes are palette tokens, and no screen hard-codes them", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toContain("--stripe: #2a1650;");
    expect(css).toContain("--stage: #3b1d6e;");
    for (const f of [
      "components/game/IntroScreen.tsx",
      "app/how-to-play/page.tsx",
      "components/investigate/InvestigateScreen.tsx",
      "components/stage/InterrogationStage.tsx",
      "components/dialogue/InterrogationScreen.tsx",
    ]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/#2a1650|#3b1d6e/i);
      expect(src, f).toMatch(/var\(--(stripe|stage)\)/);
    }
    expect(readFileSync("components/effects/emotion-map.ts", "utf8")).not.toContain("bg-yellow-300");
  });

  it.skipIf(!HAS_SOLUTION)("Tallyho's theme paints the washes from its own backdrop", async () => {
    const t = (await loadCase("tallyho")).theme;
    expect(t?.palette?.backdrop).toBe("#0c1a2e");
    const style = themeStyle(t);
    expect(style["--stripe"]).toBeDefined();
    expect(style["--stage"]).toBeDefined();
    expect(style["--stripe"]!.toLowerCase()).not.toBe("#2a1650");
    expect(style["--stage"]!.toLowerCase()).not.toBe("#3b1d6e");
    // Both washes are lighter tints of the case backdrop, so they stay in the case's own hue.
    const lum = (h: string) => [1, 3, 5].reduce((s, i) => s + parseInt(h.slice(i, i + 2), 16), 0);
    expect(lum(style["--stripe"]!)).toBeGreaterThan(lum("#0c1a2e"));
    expect(lum(style["--stage"]!)).toBeGreaterThan(lum(style["--stripe"]!));
  });
});
