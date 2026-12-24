"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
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
 */
export function NewLeadToast({ lead, onDone, holdMs = NEW_LEAD_TOAST_MS }: { lead: PublicProgress["leads"][number] | null; onDone: () => void; holdMs?: number }) {
  useEffect(() => {
    if (!lead) return;
    const t = setTimeout(onDone, holdMs);
    return () => clearTimeout(t);
  }, [lead, onDone, holdMs]);
  return (
    <div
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
