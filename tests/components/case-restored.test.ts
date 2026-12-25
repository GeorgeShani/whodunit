// @vitest-environment happy-dom
/** Returning players who Continue see a short cue that the case was restored. */
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CaseRestoredNotice } from "@/components/game/CaseRestoredNotice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("case restored cue", () => {
  it("summarises what was kept and that conversations start fresh", () => {
    act(() =>
      root.render(
        h(CaseRestoredNotice, {
          clues: 3,
          testimonies: 1,
          searched: 2,
        }),
      ),
    );
    const n = document.querySelector("[data-case-restored]");
    expect(n).not.toBeNull();
    expect(n?.getAttribute("role")).toBe("status");
    expect(n?.textContent).toMatch(/case restored/i);
    expect(n?.textContent).toMatch(/3 clues/);
    expect(n?.textContent).toMatch(/notebook/i);
    expect(n?.textContent).toMatch(/conversation/i);
  });
});
