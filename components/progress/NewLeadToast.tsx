"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PublicProgress } from "@/engine/progress";

/** How long the toast stays (#37: it used to hold for 3.6 s). */
export const NEW_LEAD_TOAST_MS = 2200;

/**
 * Motion for the sting card. Only y / opacity / scale — never `x` or a centering
 * `translateX`, so Framer Motion's `transform` cannot fight a `left-1/2 -translate-x-1/2`
 * class and slide the toast sideways before it settles.
 */
export const NEW_LEAD_TOAST_MOTION = {
  initial: { y: 40, opacity: 0, scale: 0.96 },
  animate: { y: 0, opacity: 1, scale: 1 },
  exit: { y: 40, opacity: 0, scale: 0.96 },
} as const;


/** Gap kept between the toast and anything it moves away from. */
export const LEAD_TOAST_GAP = 8;
/** Older name for the same gap. */
export const LEAD_TOAST_METER_GAP = LEAD_TOAST_GAP;

export type ToastBox = { top: number; bottom: number; left: number; right: number };
const overlaps = (a: ToastBox, b: ToastBox) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

/**
 * Where the toast should sit (its top edge), or null to keep its default spot.
 *
 * The toast must cover no controls, cards or text. If its default spot is clear it stays there. Otherwise it
 * considers spots just under the fixed How to Play / mute HUD, and just below or just above each obstacle.
 * It takes the clear spot inside the viewport nearest to its default spot; if nothing is clear it takes
 * the spot that covers the least. Used at every width: phones move below the stress meters on interrogation
 * and confront, desktop / tablet move off the suspect and room cards, Search / Confront / ASK buttons, etc.
 */
export function leadToastPlacement(
  toast: ToastBox,
  obstacles: ToastBox[],
  opts: { hudTop: number; viewportTop?: number; viewportBottom: number; gap?: number },
): number | null {
  const gap = opts.gap ?? LEAD_TOAST_GAP;
  const h = toast.bottom - toast.top;
  const vTop = opts.viewportTop ?? 0;
  const hits = (top: number) => {
    const box = { ...toast, top, bottom: top + h };
    return obstacles.filter((o) => overlaps(box, o));
  };
  if (!hits(toast.top).length) return null;
  const inside = (top: number) => top >= vTop && top + h <= opts.viewportBottom;
  const cands: number[] = [opts.hudTop];
  for (const o of obstacles) cands.push(o.bottom + gap, o.top - gap - h);
  // Nearest clear spot to the default first, so the toast moves as little as possible.
  const order = cands.map((top, i) => ({ top, i })).sort((a, b) => Math.abs(a.top - toast.top) - Math.abs(b.top - toast.top) || a.i - b.i);
  let best: { top: number; area: number } | null = null;
  for (const { top } of order) {
    if (!inside(top)) continue;
    const hit = hits(top);
    if (!hit.length) return top;
    const box = { ...toast, top, bottom: top + h };
    const area = hit.reduce((n, o) => n + (Math.min(box.right, o.right) - Math.max(box.left, o.left)) * (Math.min(box.bottom, o.bottom) - Math.max(box.top, o.top)), 0);
    if (!best || area < best.area) best = { top, area };
  }
  return best && best.top !== toast.top ? best.top : null;
}

/** The top edge just below the lowest meter the toast would cover, or null. */
export function leadToastTopBelowMeters(toast: ToastBox, meters: ToastBox[], gap = LEAD_TOAST_GAP): number | null {
  const hit = meters.filter((m) => overlaps(toast, m));
  if (!hit.length) return null;
  return Math.max(...hit.map((m) => m.bottom)) + gap;
}

const visible = (e: HTMLElement) => {
  if (!e.getClientRects().length) return false;
  const cs = getComputedStyle(e);
  return cs.visibility !== "hidden" && cs.display !== "none";
};

/** Top edge for a toast tucked just under the fixed How to Play / mute HUD. */
function hudBottom(): number {
  let bottom = 0;
  for (const e of document.querySelectorAll<HTMLElement>("button, a[href]")) {
    if (!visible(e) || e.closest("[data-new-lead-layer]")) continue;
    const r = e.getBoundingClientRect();
    const label = (e.getAttribute("aria-label") ?? "") + " " + (e.textContent ?? "");
    if (r.top < 80 && /how to play|mute|unmute|sound/i.test(label)) bottom = Math.max(bottom, r.bottom);
  }
  if (bottom) return bottom + LEAD_TOAST_GAP;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:calc(var(--hud-top) + var(--hud-btn) + 0.5rem);height:0;width:0;visibility:hidden";
  document.body.appendChild(probe);
  const top = probe.getBoundingClientRect().top;
  probe.remove();
  return top;
}

/**
 * Everything the toast must not cover: controls, stress meters, suspect / room cards, stamps, dialogs, and any
 * element that holds its own text. Stage pictures and plain decoration are not obstacles.
 */
export function collectToastObstacles(layer: HTMLElement): ToastBox[] {
  const out: ToastBox[] = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const skip = (e: Element) => layer.contains(e) || !visible(e as HTMLElement);
  const push = (e: Element) => {
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return;
    out.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
  };
  const controls =
    "button, a[href], textarea, input, select, summary, [role=button], [role=meter], [role=dialog], [data-stress-band], [data-suspect-id], [data-location-id], [data-case-not-ready-stamp], li";
  for (const e of document.querySelectorAll(controls)) if (!skip(e)) push(e);
  for (const e of document.querySelectorAll<HTMLElement>("body *")) {
    if (skip(e)) continue;
    let own = false;
    for (const n of e.childNodes) if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim()) own = true;
    if (own) push(e);
  }
  return out;
}

/**
 * The layer's box at its default (CSS) spot, without touching the live element.
 *
 * The old code cleared the live layer's inline top/bottom and read it back. Under reduced motion the global rule
 * gives every element a 0.01 ms transition on all properties, and a CSS transition only advances on the next frame:
 * within one task the cleared layer still reported its moved position, so the toast looked "clear" there and went
 * back to its default spot over the meters, then moved again, every frame. A detached clone with the inline
 * placement removed has no transition history, so it always reports the default spot.
 */
function defaultLayerBox(layer: HTMLElement): { top: number; bottom: number; left: number; right: number } {
  const clone = layer.cloneNode(true) as HTMLElement;
  clone.style.top = "";
  clone.style.bottom = "";
  clone.style.transition = "none";
  clone.style.visibility = "hidden";
  clone.style.pointerEvents = "none";
  clone.setAttribute("aria-hidden", "true");
  clone.removeAttribute("data-new-lead-layer");
  clone.removeAttribute("data-lead-toast-host");
  clone.removeAttribute("role");
  clone.removeAttribute("aria-live");
  (layer.parentElement ?? document.body).appendChild(clone);
  const r = clone.getBoundingClientRect();
  clone.remove();
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
}

/**
 * "NEW LEAD!" sting (driven by progress.newLeadIds, shown by LeadToastHost). Purely
 * informational (#37): it never takes a tap (pointer-events-none on the whole thing, not a
 * button) and sits low, above the safe area and clear of the header (Back, title, stress
 * meter) and the input row, so the player can keep playing underneath it.
 *
 * Positioned in a `fixed` full-width flex row so centering never depends on transforms.
 * Phones (below `sm`): the toast is one compact line tucked just under the fixed How to Play / mute HUD,
 * above the screen's Back button, so it never covers clue text, Back, or the bottom controls (Confront, Present).
 * Reduced motion comes from the global <MotionConfig reducedMotion="user">.
 * On phones, when that spot would cover a stress meter (interrogation, confront), the toast drops to just
 * below the lowest meter, over the stage picture, so the meters stay readable.
 */
export function NewLeadToast({ lead, onDone, holdMs = NEW_LEAD_TOAST_MS }: { lead: PublicProgress["leads"][number] | null; onDone: () => void; holdMs?: number }) {
  useEffect(() => {
    if (!lead) return;
    const t = setTimeout(onDone, holdMs);
    return () => clearTimeout(t);
  }, [lead, onDone, holdMs]);
  const layerRef = useRef<HTMLDivElement>(null);
  const [placedTop, setPlacedTop] = useState<number | null>(null);
  // Follow the screen under the toast while it is up (screens change under it, stages animate in, lists scroll).
  // Measured from the layer at its default spot; the card's enter/exit transform moves only the card.
  useLayoutEffect(() => {
    // When the lead clears, the card is still leaving (AnimatePresence), so keep its place.
    if (!lead || typeof window === "undefined") return;
    let raf = 0;
    const measure = () => {
      const layer = layerRef.current;
      if (!layer) return;
      const lr = defaultLayerBox(layer);
      // Horizontal span: the card's (a y-only transform leaves left/right alone); the layer spans the full width.
      const card = layer.querySelector<HTMLElement>("[data-new-lead]");
      const cr = card ? card.getBoundingClientRect() : lr;
      const base = { top: lr.top, bottom: lr.bottom, left: cr.left, right: cr.right };
      const obstacles = collectToastObstacles(layer);
      const next = leadToastPlacement(base, obstacles, { hudTop: hudBottom(), viewportBottom: window.innerHeight - 4 });
      setPlacedTop((v) => (v === next ? v : next));
    };
    const tick = () => {
      measure();
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [lead]);
  return (
    <div
      ref={layerRef}
      data-lead-toast-moved={placedTop !== null ? "" : undefined}
      style={placedTop !== null ? { top: placedTop, bottom: "auto", transition: "none" } : { transition: "none" }}
      data-new-lead-layer
      data-lead-toast-host
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-3 short:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-sm:bottom-auto max-sm:top-[calc(var(--hud-top)+var(--hud-btn)+0.5rem)]"
      aria-live="polite"
      role="status"
    >
      <AnimatePresence>
        {lead && (
          <motion.div
            key={lead.id + lead.state}
            data-new-lead
            initial={NEW_LEAD_TOAST_MOTION.initial}
            animate={NEW_LEAD_TOAST_MOTION.animate}
            exit={NEW_LEAD_TOAST_MOTION.exit}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
            className="pointer-events-none max-w-sm rounded-2xl border-4 border-black bg-accent px-4 py-1.5 text-ink shadow-[4px_4px_0_#000] max-sm:flex max-sm:max-w-full max-sm:items-baseline max-sm:gap-1.5 max-sm:rounded-xl max-sm:border-[3px] max-sm:px-2.5 max-sm:py-0.5 max-sm:shadow-[3px_3px_0_#000]"
          >
            <span className="block font-display text-xl leading-tight tracking-wider max-sm:shrink-0 max-sm:text-base">{lead.state === "closed" ? "LEAD SOLVED!" : "NEW LEAD!"}</span>
            <span className="block text-sm font-bold leading-snug max-sm:truncate max-sm:text-xs">{lead.title}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
