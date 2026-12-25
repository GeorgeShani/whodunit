// @vitest-environment happy-dom
/**
 * Title screen: wait for the resume check before START CASE can mint a new game, tell the player
 * that progress is saved in this browser, and keep Continue working once a save is found.
 */
import { createElement as h } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TitleScreen } from "@/components/game/TitleScreen";

vi.mock("@/components/effects/audio", () => ({
  getAudio: () => ({ unlock: () => {}, play: () => {}, isUnlocked: () => true }),
}));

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
const q = (sel: string) => document.querySelector<HTMLElement>(sel);

describe("title waits for the resume check", () => {
  it("START CASE does nothing while the cabinet is still being checked", () => {
    const onStart = vi.fn();
    act(() => root.render(h(TitleScreen, { tagline: "A dark and stormy night.", onStart, saveCheckPending: true })));
    expect(q("[data-save-check]")).not.toBeNull();
    const start = q("[data-new-game]");
    expect(start).not.toBeNull();
    act(() => start!.click());
    expect(onStart).not.toHaveBeenCalled();
  });

  it("a failed resume keeps New Game behind confirmation and offers a retry", () => {
    const onStart = vi.fn();
    const onNewGame = vi.fn();
    const onRetrySave = vi.fn();
    act(() =>
      root.render(
        h(TitleScreen, {
          tagline: "A dark and stormy night.",
          onStart,
          onNewGame,
          hasSave: true,
          saveCheckPending: false,
          saveCheckFailed: true,
          onRetrySave,
        }),
      ),
    );
    expect(q("[data-save-retry]")?.textContent).toMatch(/still here/i);
    act(() => q("[data-new-game]")!.click());
    expect(onNewGame).not.toHaveBeenCalled();
    expect(q("[data-new-game-confirm]")).not.toBeNull();
    act(() => q("[data-save-retry-button]")!.click());
    expect(onRetrySave).toHaveBeenCalledOnce();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("START CASE works once the check finishes and there is no save", () => {
    const onStart = vi.fn();
    act(() => root.render(h(TitleScreen, { tagline: "A dark and stormy night.", onStart, saveCheckPending: false })));
    expect(q("[data-save-check]")).toBeNull();
    act(() => q("[data-new-game]")!.click());
    expect(onStart).toHaveBeenCalledOnce();
  });
});

describe("title save reminder", () => {
  it("says progress is saved automatically in this browser for 30 days", () => {
    act(() => root.render(h(TitleScreen, { tagline: "t", onStart: () => {} })));
    const note = q("[data-save-note]");
    expect(note?.textContent).toMatch(/saved automatically/i);
    expect(note?.textContent).toMatch(/this browser/i);
    expect(note?.textContent).toMatch(/30 days/);
  });
});
