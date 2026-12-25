// @vitest-environment happy-dom
/**
 * The ending screen must never render blank: a resumed loss whose payload is missing the accusation
 * (or even the ending) still shows the outcome and PLAY AGAIN.
 */
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EndScreen } from "@/components/ending/EndScreen";
import type { AccuseResponseBody } from "@/engine/accuse-schema";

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

const suspects = [{ id: "bravo", name: "Blair Bravo" }] as never;
const motives = [{ id: "revenge", label: "Revenge" }] as never;
const evidence = [{ id: "heavy-wrench", name: "Heavy Wrench" }] as never;

const render = (result: AccuseResponseBody, onPlayAgain = () => {}) =>
  act(() =>
    root.render(
      h(EndScreen, {
        result,
        suspects,
        evidence,
        motives,
        onPlayAgain,
      }),
    ),
  );

describe("ending screen never blank", () => {
  it("a loss with accusation and ending still shows the named accusation and PLAY AGAIN", () => {
    render({
      outcome: "lost",
      accusation: { murdererId: "bravo", weaponId: "heavy-wrench", motiveId: "revenge", keyEvidenceIds: ["heavy-wrench"] },
      ending: { outcome: "lost", headline: "THE MURDERER ESCAPED!", accusedId: "bravo", beats: [] },
    });
    expect(document.querySelector("[data-end-screen]")).not.toBeNull();
    expect(document.body.textContent).toMatch(/PLAY AGAIN/);
    expect(document.body.textContent).toMatch(/Blair Bravo/);
  });

  it("a resumed loss that omitted the accusation still shows the ending and PLAY AGAIN", () => {
    let played = 0;
    render(
      {
        outcome: "lost",
        ending: { outcome: "lost", headline: "THE MURDERER ESCAPED!", accusedId: "bravo", beats: [] },
      },
      () => {
        played += 1;
      },
    );
    expect(document.querySelector("[data-end-screen]")).not.toBeNull();
    expect(document.body.textContent).toMatch(/THE MURDERER ESCAPED/);
    const btn = [...document.querySelectorAll("button")].find((b) => /PLAY AGAIN/.test(b.textContent ?? ""));
    expect(btn).toBeTruthy();
    act(() => btn!.click());
    expect(played).toBe(1);
  });

  it("a finished game with neither accusation nor ending still offers PLAY AGAIN", () => {
    render({ outcome: "lost" });
    expect(document.querySelector("[data-end-screen]")).not.toBeNull();
    expect(document.body.textContent).toMatch(/PLAY AGAIN/);
  });
});
