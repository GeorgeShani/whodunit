// @vitest-environment happy-dom
/** Returning players who Continue see a short cue that the case was restored. */
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SuspectSelect } from "@/components/characters/SuspectSelect";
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

  it("keeps the dismiss control large enough to tap", () => {
    const out = renderToStaticMarkup(
      h(CaseRestoredNotice, { clues: 2, testimonies: 0, searched: 1, onDismiss: () => {} }),
    );
    expect(out).toContain("data-case-restored-dismiss");
    expect(out).toContain("min-h-11");
    expect(out).toContain("min-w-11");
    // A <p> cannot legally hold a <button>; the notice is a status region instead.
    expect(out).toMatch(/^<div[^>]*data-case-restored/);
  });

  it("sits below the HUD pad on the suspects screen so How to Play and mute cannot cover it", () => {
    const suspect = {
      id: "ann",
      name: "Ann Lee",
      role: "The Host",
      bio: "b",
      portrait: "ann",
      poses: [],
      emotion: { emotion: "calm" as const, intensity: 0.2, composure: 0.9 },
    };
    const out = renderToStaticMarkup(
      h(SuspectSelect, {
        suspects: [suspect],
        emotions: {},
        onSelect: () => {},
        onBack: () => {},
        restoredNotice: h(CaseRestoredNotice, { clues: 2, testimonies: 0, searched: 1, onDismiss: () => {} }),
      }),
    );
    const pad = out.indexOf("data-hud-scroll-pad");
    const notice = out.indexOf("data-case-restored");
    const title = out.indexOf("PICK A SUSPECT!");
    expect(pad).toBeGreaterThan(-1);
    expect(notice).toBeGreaterThan(pad);
    expect(title).toBeGreaterThan(notice);
  });
});
