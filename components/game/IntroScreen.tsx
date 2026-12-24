"use client";

import { motion } from "framer-motion";
import type { PublicCaseView } from "@/engine/public-view";
import { CartoonButton } from "./CartoonButton";
import { CTA_BAR } from "./cta-bar";

export function IntroScreen({ view, onContinue }: { view: PublicCaseView; onContinue: () => void }) {
  const foundIn = view.locations.find((l) => l.id === view.victim.foundAtLocationId)?.name;
  return (
    <main className="flex min-h-0 flex-1 flex-col bg-[repeating-linear-gradient(45deg,var(--stripe)_0_24px,var(--backdrop)_24px_48px)]">
      <div className="screen-scroll flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-6 px-6 pb-6 pt-16">
      <motion.h1
        data-autofocus
        tabIndex={-1}
        className="font-display text-5xl tracking-wider text-accent [-webkit-text-stroke:2px_#000] drop-shadow-[4px_4px_0_#000] sm:text-6xl"
        initial={{ y: -60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
      >
        {view.meta.title}
      </motion.h1>
      <motion.div
        className="max-w-2xl space-y-4 rounded-3xl border-4 border-black bg-paper p-6 text-lg text-ink shadow-[8px_8px_0_#000]"
        initial={{ scale: 0.8, opacity: 0, rotate: 2 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ delay: 0.2, type: "spring" }}
      >
        {view.meta.intro.split(/\n\s*\n/).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        <div className="rounded-xl border-[3px] border-dashed border-black bg-red-100 p-4">
          <h2 className="font-display text-2xl tracking-wide text-red-600">THE VICTIM: {view.victim.name}</h2>
          <p className="text-base">{view.victim.description}</p>
          <p className="mt-1 text-sm font-bold">
            Found in {foundIn ?? "an undisclosed location"} at {view.victim.foundAt}. Cause of death: {view.victim.causeOfDeath}
          </p>
        </div>
      </motion.div>
      </div>
      {/* The card can be taller than the screen, so the button stays in reach, in a bar BELOW the scroll area (CTA_BAR):
          nothing scrolls under it, so it never covers the story or the victim box. */}
      <div data-cta-bar className={CTA_BAR}>
        <CartoonButton tone="red" className="min-h-14 w-full max-w-md font-display text-2xl tracking-widest short:min-h-12 sm:w-auto" onClick={onContinue}>
          MEET THE SUSPECTS →
        </CartoonButton>
      </div>
    </main>
  );
}
