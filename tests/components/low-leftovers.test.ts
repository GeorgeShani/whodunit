/**
 * LOW leftovers: #127 (Tallyho How to Play wording and the shared og image alt), the #107 lead toast on phones,
 * and the #108 CASE NOT READY stamp overlapping the Accuse button.
 */
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CasePresentation } from "@/components/game/CasePresentation";
import { ManualContent } from "@/components/help/ManualContent";
import { leadToastTopBelowMeters, NewLeadToast } from "@/components/progress/NewLeadToast";
import { SuspectSelect } from "@/components/characters/SuspectSelect";
import { getManual } from "@/lib/how-to-play.server";
import { loadCase } from "@/engine/case-loader";
import { settingOf } from "@/engine/presentation";

const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("#127 How to Play follows the case setting", () => {
  const manual = getManual();
  it("the source manual keeps the first case's exact wording", () => {
    const md = readFileSync("docs/HOW_TO_PLAY.md", "utf8");
    expect(md).toContain("Open **🔍 Investigate** to see every room in the house.");
    expect(md).toContain("Good luck, detective. Somebody in this house is counting on you not noticing something.");
  });
  it("without a setting (first case, standalone page) the rendered manual still says house", () => {
    const out = text(renderToStaticMarkup(h(ManualContent, { manual, level: 2 })));
    expect(out).toContain("every room in the house.");
    expect(out).toContain("Somebody in this house is counting on you");
  });
  // Never skipped (Greptile P2): loadCase resolves the solution the way the engine does (private mirror, then the
  // local cases/tallyho/solution.json, then CASE_SOLUTION_TALLYHO). If none is found, fail loudly instead of skipping.
  it("inside Tallyho the manual says ship, never house", async () => {
    const c = await loadCase("tallyho").catch((e: unknown) => {
      throw new Error(
        "Tallyho could not be loaded with its solution (checked the private mirror, cases/tallyho/solution.json and CASE_SOLUTION_TALLYHO). " +
          "This test needs the Tallyho solution and must not be skipped. Cause: " + (e instanceof Error ? e.message : String(e)),
      );
    });
    if (!c.solution) throw new Error("Tallyho loaded without a solution (private mirror, cases/tallyho/solution.json, CASE_SOLUTION_TALLYHO all missing).");
    const setting = settingOf(c);
    expect(setting?.site).toBe("the ship");
    const out = text(
      renderToStaticMarkup(h(CasePresentation, { setting, theme: c.theme, children: h(ManualContent, { manual, level: 3, collapsible: true }) })),
    );
    expect(out).toContain("every room in the ship.");
    expect(out).toContain("Somebody in this ship is counting on you");
    expect(out).not.toMatch(/\bhouse\b/);
  });
  it("the shared social image alt text names no case's setting", () => {
    for (const f of ["app/opengraph-image.alt.txt", "app/twitter-image.alt.txt"]) {
      const alt = readFileSync(f, "utf8");
      expect(alt, f).not.toMatch(/manor|library|blackwood|house|ship|yacht/i);
    }
  });
});

describe("#107 lead toast on phones", () => {
  const lead = { id: "l1", title: "What struck his lordship down?", state: "closed" as const };
  const out = renderToStaticMarkup(h(NewLeadToast, { lead, onDone: () => {} }));
  it("docks under the HUD at the top below sm and stays compact", () => {
    expect(out).toContain("max-sm:top-[calc(var(--hud-top)+var(--hud-btn)+0.5rem)]");
    expect(out).toContain("max-sm:bottom-auto");
    expect(out).toContain("max-sm:text-xs");
  });
  it("keeps role=status, aria-live=polite, no pointer events and nothing focusable", () => {
    expect(out).toContain('role="status"');
    expect(out).toContain('aria-live="polite"');
    expect(out).toContain("pointer-events-none");
    expect(out).not.toContain("<button");
    expect(out).not.toContain("tabindex");
  });
});

describe("#108 CASE NOT READY stamp", () => {
  it("starts below the Accuse button and stays centred", () => {
    const out = renderToStaticMarkup(
      h(SuspectSelect, {
        suspects: [{ id: "ann", name: "Ann Lee", role: "The Host", bio: "b", portrait: "ann", poses: [], emotion: { emotion: "calm" as const, intensity: 0.2, composure: 0.9 } }],
        emotions: {},
        onSelect: () => {},
        onBack: () => {},
        onAccuse: () => {},
        accuseReady: false,
      }),
    );
    const stamp = out.match(/<span[^>]*data-case-not-ready-stamp[^>]*>/)?.[0] ?? "";
    expect(stamp).toContain("top-[calc(100%+0.75rem)]");
    expect(stamp).toContain("left-1/2");
    expect(stamp).toContain("-translate-x-1/2");
  });
});

describe("#107 phone lead toast vs stress meters (interrogation, confront)", () => {
  // Phone interrogation at 390: the compact toast sits at y 64-94, the STRESS meter at about y 76-128.
  const toast = { top: 64, bottom: 94, left: 47, right: 343 };
  it("moves the toast to just below a meter it would cover", () => {
    expect(leadToastTopBelowMeters(toast, [{ top: 76, bottom: 128, left: 20, right: 148 }])).toBe(136);
  });
  it("uses the lowest of several covered meters (confront has two)", () => {
    expect(
      leadToastTopBelowMeters(toast, [
        { top: 76, bottom: 117, left: 16, right: 163 },
        { top: 76, bottom: 121, left: 227, right: 374 },
      ]),
    ).toBe(129);
  });
  it("keeps the default spot when no meter is under the toast", () => {
    expect(leadToastTopBelowMeters(toast, [])).toBeNull();
    // Desktop-style meter far to the right, or a meter below the toast, is not covered.
    expect(leadToastTopBelowMeters({ top: 628, bottom: 692, left: 512, right: 768 }, [{ top: 76, bottom: 128, left: 612, right: 821 }])).toBeNull();
    expect(leadToastTopBelowMeters(toast, [{ top: 94, bottom: 140, left: 20, right: 148 }])).toBeNull();
  });
});
