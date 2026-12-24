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


/** Gap kept between a stress meter and the phone toast moved below it. */
export const LEAD_TOAST_METER_GAP = 8;

type Box = { top: number; bottom: number; left: number; right: number };
const overlaps = (a: Box, b: Box) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

/**
 * Phones: the interrogation and confront screens put stress meters just under the header, where the compact
 * top toast sits. If the toast (at its default spot) would cover a meter, return the top edge that puts it
 * just below the lowest meter it would cover; otherwise null (keep the default spot).
 */
export function leadToastTopBelowMeters(toast: Box, meters: Box[], gap = LEAD_TOAST_METER_GAP): number | null {
  const hit = meters.filter((m) => overlaps(toast, m));
  if (!hit.length) return null;
  return Math.max(...hit.map((m) => m.bottom)) + gap;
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
  const [belowMeters, setBelowMeters] = useState<number | null>(null);
  // Phones only: follow the stress meters while the toast is up (screens change under it, and the stage
  // animates in). Measured from the layer at its default spot; the card's enter/exit transform moves only the card.
  useLayoutEffect(() => {
    // When the lead clears, the card is still leaving (AnimatePresence), so keep its place.
    if (!lead || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const phone = window.matchMedia("(max-width: 639px)");
    let raf = 0;
    const measure = () => {
      const layer = layerRef.current;
      if (!layer || !phone.matches) {
        setBelowMeters((v) => (v === null ? v : null));
        return;
      }
      const applied = layer.style.top;
      layer.style.top = "";
      const lr = layer.getBoundingClientRect();
      layer.style.top = applied;
      // Horizontal span: the card's (a y-only transform leaves left/right alone); the layer spans the full width.
      const card = layer.querySelector<HTMLElement>("[data-new-lead]");
      const cr = card ? card.getBoundingClientRect() : lr;
      const base = { top: lr.top, bottom: lr.bottom, left: cr.left, right: cr.right };
      const meters = [...document.querySelectorAll<HTMLElement>("[data-stress-band]")]
        .filter((m) => m.getClientRects().length > 0 && getComputedStyle(m).visibility !== "hidden")
        .map((m) => m.getBoundingClientRect());
      const next = leadToastTopBelowMeters(base, meters);
      setBelowMeters((v) => (v === next ? v : next));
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
      data-below-meters={belowMeters ?? undefined}
      style={belowMeters !== null ? { top: belowMeters } : undefined}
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
