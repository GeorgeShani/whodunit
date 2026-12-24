"use client";

import { useEffect, useRef, useState } from "react";

/**
 * #103: a sticky top strip plus extra bottom padding so the fixed How to Play / mute
 * controls never sit on top of scrolled card text. The strip takes a HUD-sized bite at
 * the start of the scroll (so the header starts clear of the buttons) and stays put,
 * so later cards slide under a solid bar rather than under the pills.
 *
 * The strip is transparent at rest (nothing scrolled under the HUD yet) and only paints
 * its dark blurred bar once the screen's scroll area has actually scrolled.
 */
export const HUD_CLEAR_CLASS =
  "pointer-events-none sticky top-0 z-40 -mx-4 mb-1 h-[calc(var(--hud-top)+var(--hud-btn)+0.5rem)] w-[calc(100%+2rem)] shrink-0 transition-[background-color,backdrop-filter] duration-150 motion-reduce:transition-none sm:-mx-6 sm:w-[calc(100%+3rem)]";

/** Painted only while the scroll area is scrolled away from the top. */
export const HUD_CLEAR_SCROLLED_CLASS = "bg-black/55 backdrop-blur-md";

export const HUD_CLEAR_BOTTOM = "pb-16 sm:pb-20";

/** Nearest ancestor that scrolls vertically (the screen's `.screen-scroll` main). */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

export function HudClear() {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const scroller = scrollParent(ref.current);
    if (!scroller) return;
    const update = () => setScrolled(scroller.scrollTop > 0);
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    return () => scroller.removeEventListener("scroll", update);
  }, []);
  return (
    <div
      ref={ref}
      aria-hidden
      data-hud-scroll-pad
      data-hud-scrolled={scrolled ? "" : undefined}
      className={scrolled ? `${HUD_CLEAR_CLASS} ${HUD_CLEAR_SCROLLED_CLASS}` : HUD_CLEAR_CLASS}
    />
  );
}
