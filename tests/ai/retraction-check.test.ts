/** #48: a revealed secret is never denied or retracted (breakdowns included); data-driven cues, both cases. */
import { beforeAll, describe, expect, it } from "vitest";
import { loadCase } from "@/engine/case-loader";
import type { LoadedCase } from "@/engine/case-schema";
import { coreGuiltSecretIds, guiltProfile } from "@/engine/core-guilt";
import { findRetraction } from "@/ai/retraction-check";
import { FIXTURES_DIR } from "../helpers/fixture";

let c: LoadedCase;
let hl: LoadedCase;
beforeAll(async () => {
  c = await loadCase("blackwood");
  hl = await loadCase("harbor-light", FIXTURES_DIR);
});
const murderer = () => c.characters.find((x) => x.id === c.solution.murdererId)!;
// The murderer's secrets that are not core guilt: left-dining (the one with a stress threshold) and new-will (the other).
const nonCore = () => murderer().secrets.filter((s) => !coreGuiltSecretIds(c).has(s.id));
const LEFT_DINING = () => nonCore().find((s) => s.revealConditions?.stressThreshold !== undefined)!.id;
const NEW_WILL = () => nonCore().find((s) => s.revealConditions?.stressThreshold === undefined)!.id;
const R = () => [NEW_WILL(), LEFT_DINING()];
// #131: the speaker is read from the loaded solution, not named here.
const v = (line: string, revealed: string[] = R()) => findRetraction(line, c, c.solution.murdererId, revealed, guiltProfile(c));

describe("findRetraction (#48)", () => {
  it("catches the Gremlin breakdown line after new-will was revealed", () => {
    const r = v("NO! YOU MONSTER—HOW DARE YOU ACCUSE ME LIKE THIS?! I KNOW NOTHING OF ANY WILL OR LIBRARY IN THE DARK! LEAVE ME BE!", [NEW_WILL()]);
    expect(r).toMatchObject({ secretId: NEW_WILL(), kind: "denies_key_claim" });
  });

  it.each([
    ["I never burned that letter, Inspector.", "denies_key_claim"],
    ["There was no new will, darling.", "denies_key_claim"],
    ["I've never seen that letter in my life!", "denies_key_claim"],
    ["I never left the dining room.", "denies_key_claim"],
    ["Our little chat was about the Sunday menu, nothing more.", "restates_superseded_story"],
  ])("rejects %s", (line, kind) => {
    expect(v(line)?.kind).toBe(kind);
  });

  it.each([
    "Yes, I burned the letter. I am not sorry I burned the letter.",
    "I will not discuss it further, darling.",
    "Nothing will make me say more. I knew of the will; that is all.",
    "I know nothing of any library in the dark, Inspector.", // the scene: the culprit may always deny the murder's own terms
    "I never touched the candlestick.",
    "Not just the will, darling, the whole wretched estate.",
    "I left the dining room for a few minutes, that is all.",
    "That is no business of yours, Inspector.",
    "Archibald and I sat by the fire before the candles, and then I left.",
  ])("accepts %s", (line) => {
    expect(v(line)).toBeNull();
  });

  it("Gregory (in-hall admitted) may still say he saw nothing in the dark", () => {
    expect(findRetraction("Er, well... I didn't see nothin' in the dark, sir. Just heard a thud, that's all.", c, "gregory", ["s-gregory-in-hall"], guiltProfile(c))).toBeNull();
  });

  it("a secret not yet revealed can still be denied", () => {
    expect(v("There was no new will, darling.", [])).toBeNull();
    expect(v("There was no new will, darling.", [LEFT_DINING()])).toBeNull();
  });

  it("is case-agnostic (harbor-light fixture: the cook's rum)", () => {
    const g = guiltProfile(hl);
    expect(findRetraction("There's no rum in my galley, never was.", hl, "cook-marlow", ["marlow-secret"], g)?.secretId).toBe("marlow-secret");
    expect(findRetraction("Aye, the rum's for the captain. Happy now?", hl, "cook-marlow", ["marlow-secret"], g)).toBeNull();
    expect(findRetraction("There's no rum in my galley.", hl, "cook-marlow", [], g)).toBeNull();
  });
});

describe("negated true lines are not retractions", () => {
  it("negating the old story confirms the admission", () => {
    expect(v("It was not the Sunday menu, darling. It was the will.", [NEW_WILL()])).toBeNull();
    expect(findRetraction("I didn't see nothin' of the blow, sir, only her at the door after.", c, "gregory", ["s-gregory-saw-victoria"], guiltProfile(c))).toBeNull();
  });
  it("restating the old story is still caught, and so is denying the secret's own claim", () => {
    expect(v("Our little chat? The Sunday menu. Nothing more.", [NEW_WILL()])?.kind).toBe("restates_superseded_story");
    expect(v("I know nothing of any will.", [NEW_WILL()])?.kind).toBe("denies_key_claim");
  });
});
