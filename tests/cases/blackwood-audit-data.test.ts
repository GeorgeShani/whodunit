/**
 * Case-split step 3 (Gremlin r26): this suite is Blackwood-specific and pairs suspects with guilt, secrets, lies or the solution, so it lives in the private mirror at
 * tests/suites/cases/blackwood-audit-data.suite.ts. This thin runner loads it from the mirror. If the mirror is missing it fails loudly (Blackwood is split),
 * unless the explicit local escape hatch CASE_DATA_ALLOW_MISSING_SPLIT=1 is set, and then it skips.
 */
import { describe, it } from "vitest";
import { importFromMirror } from "../helpers/mirror";

if (!(await importFromMirror("tests/suites/cases/blackwood-audit-data.suite.ts"))) {
  describe.skip("blackwood audit data (private mirror missing; CASE_DATA_ALLOW_MISSING_SPLIT=1)", () => {
    it("runs from the private mirror only", () => {});
  });
}
