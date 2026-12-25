/**
 * Resuming a finished game: a LOSS rebuilt from closed_games must carry enough for the ending screen
 * (outcome, ending, and the player's accusation). A WIN already did. Both public cases.
 * Uses synthetic losing accusations; never asserts or prints the real culprit.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { handleAccuse } from "@/engine/accuse-handler";
import { loadCase } from "@/engine/case-loader";
import type { LoadedCase } from "@/engine/case-schema";
import { createInitialGameState } from "@/engine/game-state";
import { handleResume } from "@/engine/resume-handler";
import { decodeStateToken, encodeStateToken, newGameId } from "@/engine/state-token";
import type { Accusation, GameState } from "@/engine/types";
import { memoryClosedGames } from "@/lib/closed-games";
import { memorySavedGames } from "@/lib/saved-games";
import { TEST_ENV } from "../helpers/grok-mock";
import { splitCaseWithoutMirror } from "../helpers/has-solution";
import { winningAccusation } from "../helpers/winning";

function readyGame(c: LoadedCase): GameState {
  const g = createInitialGameState(c);
  g.gameId = newGameId();
  g.saveVersion = 1;
  g.discoveredEvidenceIds = c.evidence.map((e) => e.id);
  for (const ch of c.characters) {
    g.characters[ch.id]!.interrogationCount = 8;
    for (const s of ch.secrets) {
      g.characters[ch.id]!.revealedSecretIds.push(s.id);
      if (!g.revealedSecretIds.includes(s.id)) g.revealedSecretIds.push(s.id);
    }
  }
  return g;
}

/** A legal accusation that cannot win: wrong weapon, so even naming a suspect at random still loses. */
function losingAccusation(c: LoadedCase): Accusation {
  const weapon = c.evidence.find((e) => e.id !== c.solution.weaponId) ?? c.evidence[0]!;
  const motive = c.motives.find((m) => m.id !== c.solution.motiveId) ?? c.motives[0]!;
  const accused = c.characters.find((ch) => ch.id !== c.solution.murdererId) ?? c.characters[0]!;
  return {
    murdererId: accused.id,
    ...(c.accuse?.askHelper ? { accompliceId: null } : {}),
    weaponId: weapon.id,
    motiveId: motive.id,
    keyEvidenceIds: [weapon.id],
  };
}

async function loseThenResume(c: LoadedCase) {
  const closed = memoryClosedGames();
  const saves = memorySavedGames();
  const g = readyGame(c);
  const token = encodeStateToken(g, TEST_ENV);
  const lost = await handleAccuse({ accusation: losingAccusation(c), stateToken: token, caseId: c.id }, { caseData: c, env: TEST_ENV, closed });
  expect(lost.status).toBe(200);
  expect(lost.body.outcome).toBe("lost");
  expect(lost.body.accusation).toBeDefined();
  expect(lost.body.ending).toBeDefined();
  const gameId = g.gameId!;
  await saves.upsertSave({ gameId, caseId: c.id, stateToken: lost.body.stateToken!, version: decodeStateToken(lost.body.stateToken, c, TEST_ENV).ok ? (decodeStateToken(lost.body.stateToken, c, TEST_ENV) as { ok: true; game: GameState }).game.saveVersion ?? 2 : 2 });
  const resumed = await handleResume({ gameId, caseId: c.id }, { caseData: c, env: TEST_ENV, saves, closed });
  return { lost, resumed, gameId, closed, saves };
}

describe.skipIf(splitCaseWithoutMirror("blackwood"))("resume a lost Blackwood game", () => {
  let c: LoadedCase;
  beforeAll(async () => {
    c = await loadCase("blackwood");
  });

  it("Continue after a loss gets the accusation and ending, never the solution", async () => {
    const { lost, resumed } = await loseThenResume(c);
    expect(resumed.status).toBe(200);
    expect(resumed.body.closed?.outcome).toBe("lost");
    expect(resumed.body.closed?.ending).toBeDefined();
    expect(resumed.body.closed?.accusation?.murdererId).toBe(lost.body.accusation!.murdererId);
    expect(resumed.body.closed?.accusation?.weaponId).toBe(lost.body.accusation!.weaponId);
    expect(resumed.body.closed?.solution).toBeUndefined();
    expect(resumed.body.closed?.verdict).toBeUndefined();
  });

  it("a closed loss whose cabinet token is still the pre-accusation save still yields an ending the screen can show", async () => {
    const closed = memoryClosedGames();
    const saves = memorySavedGames();
    const g = readyGame(c);
    const token = encodeStateToken(g, TEST_ENV);
    await closed.closeGame({ gameId: g.gameId!, caseId: c.id, outcome: "lost", accusedId: c.characters[0]!.id });
    await saves.upsertSave({ gameId: g.gameId!, caseId: c.id, stateToken: token, version: 1 });
    const resumed = await handleResume({ gameId: g.gameId, caseId: c.id }, { caseData: c, env: TEST_ENV, saves, closed });
    expect(resumed.status).toBe(200);
    expect(resumed.body.closed?.outcome).toBe("lost");
    expect(resumed.body.closed?.ending).toBeDefined();
    expect(resumed.body.closed?.solution).toBeUndefined();
    // The ending screen needs either the accusation or a fallback that still offers Play Again; the payload
    // itself must at least name the outcome so the client never routes to a blank ending.
    expect(resumed.body.snapshot?.outcome === "lost" || resumed.body.closed?.outcome === "lost").toBe(true);
    expect(resumed.body.closed?.ending?.headline).toBeTruthy();
  });
});

describe.skipIf(splitCaseWithoutMirror("tallyho"))("resume a lost Tallyho game", () => {
  let c: LoadedCase;
  beforeAll(async () => {
    c = await loadCase("tallyho");
  });

  it("Continue after a loss gets the accusation and ending, never the solution", async () => {
    const { lost, resumed } = await loseThenResume(c);
    expect(resumed.status).toBe(200);
    expect(resumed.body.closed?.outcome).toBe("lost");
    expect(resumed.body.closed?.ending).toBeDefined();
    expect(resumed.body.closed?.accusation?.murdererId).toBe(lost.body.accusation!.murdererId);
    expect(resumed.body.closed?.solution).toBeUndefined();
    expect(resumed.body.closed?.verdict).toBeUndefined();
  });
});

describe.skipIf(splitCaseWithoutMirror("blackwood"))("resume a won Blackwood game still works", () => {
  it("a stored win still carries accusation, ending and the solution", async () => {
    const c = await loadCase("blackwood");
    const closed = memoryClosedGames();
    const saves = memorySavedGames();
    const g = readyGame(c);
    const token = encodeStateToken(g, TEST_ENV);
    const win = winningAccusation(c, {
      keyEvidenceIds: c.solution.keyEvidenceIds.slice(0, Math.max(1, c.solution.minKeyEvidence ?? 1)),
      ...(c.solution.keyTestimonyIds?.length ? { keyTestimonyIds: c.solution.keyTestimonyIds.slice(0, c.solution.minKeyTestimony ?? 1) } : {}),
    });
    const won = await handleAccuse({ accusation: win, stateToken: token, caseId: c.id }, { caseData: c, env: TEST_ENV, closed });
    expect(won.body.outcome).toBe("won");
    await saves.upsertSave({
      gameId: g.gameId!,
      caseId: c.id,
      stateToken: won.body.stateToken!,
      version: (decodeStateToken(won.body.stateToken, c, TEST_ENV) as { ok: true; game: GameState }).game.saveVersion ?? 2,
    });
    const resumed = await handleResume({ gameId: g.gameId, caseId: c.id }, { caseData: c, env: TEST_ENV, saves, closed });
    expect(resumed.body.closed?.outcome).toBe("won");
    expect(resumed.body.closed?.accusation).toBeDefined();
    expect(resumed.body.closed?.ending).toBeDefined();
    expect(resumed.body.closed?.solution).toBeDefined();
  });
});
