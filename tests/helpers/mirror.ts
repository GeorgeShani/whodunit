/**
 * Case-split step 3: the private mirror root for tests that copy cases/blackwood into a temp dir (a temp cases dir
 * never resolves the mirror itself). Undefined when no mirror is available, so the copy loads as a plain folder.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CASES_DIR } from "@/engine/case-loader";
import { resolvePrivateRoot } from "@/engine/case-private";

export function mirrorForCopies(): string | undefined {
  const root = resolvePrivateRoot(DEFAULT_CASES_DIR, DEFAULT_CASES_DIR);
  return root && existsSync(path.join(root, "cases")) ? root : undefined;
}

/** True when the private mirror with Blackwood's private data is available. */
export function hasBlackwoodMirror(): boolean {
  const root = mirrorForCopies();
  return !!root && existsSync(path.join(root, "cases", "blackwood", "timeline.json"));
}
