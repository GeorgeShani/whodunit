"use client";

import { SCREEN_ACTIONS, SCREEN_HEADER, SCREEN_HEADER_SPACER, SCREEN_TITLE } from "@/components/game/screen-header";
import { HUD_CLEAR_BOTTOM, HudClear } from "@/components/game/HudClear";
import { StressMeter } from "@/components/stress/StressMeter";
import { CartoonButton } from "@/components/game/CartoonButton";
import { backdropStyle } from "@/components/game/backdrop";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import type { PublicSuspect } from "@/engine/public-view";
import type { Emotion } from "@/engine/types";
import { EmotionBadge } from "./EmotionBadge";
import { Portrait } from "./Portrait";
import { suspectLayout } from "./suspect-layout";

export function SuspectSelect({
  suspects,
  emotions,
  onSelect,
  onBack,
  onInvestigate,
  onOpenNotebook,
  onAccuse,
  cluesFound,
  stress = {},
  backdrop,
  accuseReady = true,
  questioned,
  restoredNotice,
}: {
  suspects: PublicSuspect[];
  emotions: Record<string, Emotion>;
  onSelect: (id: string) => void;
  onBack: () => void;
  /** Open the Investigate screen (location search). */
  onInvestigate?: () => void;
  /** Open the detective's notebook (evidence + testimony, present to anyone). */
  onOpenNotebook?: () => void;
  /** Open the accusation form; offered once at least one clue is found (Phase 8). */
  onAccuse?: () => void;
  /** Engine stress per suspect (Phase 7); a meter shows once someone has been rattled. */
  stress?: Record<string, number>;
  /** Number of clues in the notebook. */
  cluesFound?: number;
  /** Case backdrop (e.g. the manor hall, ART_BIBLE §7.2); falls back to the purple radial. */
  backdrop?: string;
  /** false while the accuse gate is shut: ACCUSE is stamped CASE NOT READY (still tappable: it explains why). */
  accuseReady?: boolean;
  /** "questioned n/need" badges (progress.questioned); absent when the case does not ask for it. */
  questioned?: { need: number; counts: Record<string, number> };
  /** After Continue: the case-restored cue, placed below the HUD pad so the top-right buttons cannot cover it. */
  restoredNotice?: ReactNode;
}) {
  const L = suspectLayout(suspects.length);
  return (
    <main
      className={`screen-scroll ${HUD_CLEAR_BOTTOM} flex min-h-0 flex-1 flex-col items-center gap-5 px-4 pt-3 sm:gap-8 sm:px-6 sm:pt-10 ${
        backdrop ? "bg-backdrop bg-cover bg-center" : "bg-[radial-gradient(circle_at_top,#7b1fa2_0%,var(--backdrop)_70%)]"
      }`}
      style={backdropStyle(backdrop)}
    >
      <HudClear />
      {restoredNotice}
      {/* Phones: back link (the mute toggle and the How to Play button own the top-right corner), then the title, then a two-button action bar. */}
      <div className={`${SCREEN_HEADER} max-w-6xl`}>
        <CartoonButton tone="white" onClick={onBack} aria-label="Back to the case file" className="order-1 min-h-12 shrink-0 text-base">
          <span aria-hidden>←</span> Case file
        </CartoonButton>
        <h1
          data-autofocus
          tabIndex={-1}
          className={`${SCREEN_TITLE} font-display text-[clamp(2.25rem,11vw,3rem)] leading-none tracking-wider text-accent [-webkit-text-stroke:2px_#000] drop-shadow-[4px_4px_0_#000] sm:text-6xl`}
        >
          PICK A SUSPECT!
        </h1>
        {onInvestigate ? (
          <div className={`${SCREEN_ACTIONS} grid grid-cols-2 gap-3 sm:flex sm:items-center sm:gap-2`}>
            {onOpenNotebook && (
              <CartoonButton tone="white" onClick={onOpenNotebook} aria-haspopup="dialog" className="min-h-12 px-3 text-base">
                <span aria-hidden>📓</span> Notebook
              </CartoonButton>
            )}
            <CartoonButton tone="red" onClick={onInvestigate} className="min-h-12 px-3 text-base">
              <span aria-hidden>🔍</span> Investigate
              {cluesFound !== undefined && (
                <span className="ms-1 rounded-full border-2 border-black bg-accent px-2 py-0.5 text-sm font-black text-ink" aria-label={`${cluesFound} clue${cluesFound === 1 ? "" : "s"}`}>
                  {cluesFound}
                </span>
              )}
            </CartoonButton>
          </div>
        ) : (
          <span className={SCREEN_HEADER_SPACER} />
        )}
      </div>
      {onAccuse && (
        <div className={`relative w-full max-w-sm sm:w-auto ${accuseReady ? "sm:-my-4" : "mb-12 sm:mb-16"}`}>
          <CartoonButton
            tone="red"
            onClick={onAccuse}
            data-accuse-open
            {...(accuseReady ? {} : { "data-accuse-locked": true, "aria-label": "Accuse: case not ready" })}
            className={`relative min-h-14 w-full font-display text-3xl tracking-widest ${accuseReady ? "ring-4 ring-accent" : "opacity-80 ring-4 ring-neutral-400"}`}
          >
            {accuseReady ? "⚖️ ACCUSE!" : <>🔒 ACCUSE</>}
          </CartoonButton>
          {!accuseReady && (
            <span
              aria-hidden
              data-case-not-ready-stamp
              className="absolute left-1/2 top-[calc(100%+0.75rem)] z-10 -translate-x-1/2 rotate-[-6deg] rounded-md border-[3px] border-black bg-accent px-2 py-0.5 font-sans text-sm font-black uppercase tracking-normal text-ink shadow-[2px_2px_0_#000]"
            >
              Case not ready
            </span>
          )}
        </div>
      )}
      <ul className={L.list} {...(L.compact ? { "data-suspects-compact": true } : {})}>
        {suspects.map((s, i) => {
          const emotion = emotions[s.id] ?? s.emotion.emotion;
          return (
            <motion.li
              key={s.id}
              {...(L.compact ? { className: "min-w-0" } : {})}
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.1 * i, type: "spring", stiffness: 220, damping: 16 }}
            >
              <motion.button
                type="button"
                onClick={() => onSelect(s.id)}
                data-suspect-id={s.id}
                whileHover={{ y: -8, rotate: i % 2 ? 1.5 : -1.5 }}
                whileTap={{ scale: 0.97 }}
                className={L.card}
              >
                <div className={L.frame}>
                  <Portrait suspect={s} emotion={emotion} className={L.portrait} decorative />
                </div>
                <div className={L.info}>
                  <span className={L.name}>{s.name}</span>
                  <span className={L.role}>{s.role}</span>
                  <span className="mt-1.5">
                    <EmotionBadge emotion={emotion} />
                  </span>
                  {questioned && (
                    <span
                      data-questioned={s.id}
                      className={`mt-1.5 rounded-full border-2 border-black px-2.5 py-0.5 text-sm font-black ${(questioned.counts[s.id] ?? 0) >= questioned.need ? "bg-lime-300" : "bg-white"}`}
                    >
                      {(questioned.counts[s.id] ?? 0) >= questioned.need ? "✔ " : ""}questioned {Math.min(questioned.counts[s.id] ?? 0, questioned.need)}/{questioned.need}
                    </span>
                  )}
                  {(stress[s.id] ?? 0) > 0 && <StressMeter value={stress[s.id]} name={s.name} compact className="mt-2 w-full max-w-56" />}
                </div>
              </motion.button>
            </motion.li>
          );
        })}
      </ul>
    </main>
  );
}
