/**
 * Case-split step 4 (Tallyho private): this suite pairs Tallyho suspects with guilt, secrets, lies or the solution, so it lives in the private mirror at
 * tests/suites/cases/tallyho-context-guard.suite.ts. This thin runner loads it from the mirror. If the mirror is missing it fails loudly (Tallyho is split),
 * unless the explicit local escape hatch CASE_DATA_ALLOW_MISSING_SPLIT=1 is set, and then it skips.
 */
import { describe, it } from "vitest";
import { importFromMirror } from "../helpers/mirror";

if (!(await importFromMirror("tests/suites/cases/tallyho-context-guard.suite.ts"))) {
  describe.skip("tallyho context guard (private mirror missing; CASE_DATA_ALLOW_MISSING_SPLIT=1)", () => {
    it("runs from the private mirror only", () => {});
  });
}
