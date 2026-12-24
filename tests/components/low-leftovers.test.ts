/**
 * LOW leftovers: #127 (Tallyho How to Play wording and the shared og image alt), the #107 lead toast on phones,
 * and the #108 CASE NOT READY stamp overlapping the Accuse button.
 */
import { readFileSync, existsSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CasePresentation } from "@/components/game/CasePresentation";
import { ManualContent } from "@/components/help/ManualContent";
import { NewLeadToast } from "@/components/progress/NewLeadToast";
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
  it.skipIf(!existsSync("cases/tallyho/solution.json"))("inside Tallyho the manual says ship, never house", async () => {
    const c = await loadCase("tallyho");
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
