"use client";

import type { UnlockLink } from "./unlock";
import { motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import { useRef, useState } from "react";
import { getAudio } from "@/components/effects/audio";
import { FirstTimePrompt } from "@/components/help/HowToPlay";
import { backdropStyle } from "./backdrop";

// Title card art: docs/ART_BIBLE.md §7.0 (assets/title/ -> /assets/title/ via sync:assets).
// Phones (max-sm): tighter tagline + button and less bottom padding so the stack clears the mansion base.
export function TitleScreen({
  tagline,
  backdrop,
  logo,
  logoAlt,
  onStart,
  onContinue,
  onNewGame,
  hasSave = false,
  resumeNotice,
  onHowToPlay,
  nextCases = [],
  saveCheckPending = false,
  saveCheckFailed = false,
  onRetrySave,
}: {
  tagline: string;
  backdrop?: string;
  /** Phase 3 (theme.logo): replaces the WHODUNIT?! logo. */
  logo?: string;
  logoAlt?: string;
  onStart: () => void;
  /** Resume the case file on the desk (absent: no Continue button). */
  onContinue?: () => void;
  /** Start a fresh file; the title asks for confirmation when hasSave is set. */
  onNewGame?: () => void;
  /** A game is already in progress (or waiting to be replayed) for this case. */
  hasSave?: boolean;
  /**
   * #96: the in-character line /api/resume sent with the save (the notes in this tab were behind, diverged from, or
   * jotted offline against the cabinet's file, which is the one Continue will open). Shown by Continue.
   */
  resumeNotice?: string;
  /** Opens the How to Play manual (absent: no button). */ onHowToPlay?: () => void;
  /** Phase 10 (3.8): cases this browser has opened by solving this one ("Next case: <title>"); absent until solved. */
  nextCases?: UnlockLink[];
  /** True while the title is still asking the cabinet whether a save exists. START CASE must wait. */
  saveCheckPending?: boolean;
  /** Resume timed out or failed while a save pointer is still on this browser. */
  saveCheckFailed?: boolean;
  onRetrySave?: () => void;
}) {
  // #9: no endless sunburst spin or button pulse under prefers-reduced-motion.
  const reduced = useReducedMotion() ?? false;
  const [confirmNew, setConfirmNew] = useState(false);
  const startNew = () => {
    const audio = getAudio();
    audio.unlock();
    audio.play("case_open");
    (onNewGame ?? onStart)();
  };
  const askOrStart = () => {
    if (saveCheckPending) return;
    if (hasSave) setConfirmNew(true);
    else startNew();
  };
  // A first tap anywhere but START unlocks audio and lets the noir theme play once over the rain (never before a gesture).
  const themed = useRef(false);
  const onFirstTap = (e: React.PointerEvent) => {
    const audio = getAudio();
    if (themed.current || audio.isUnlocked() || (e.target as HTMLElement).closest("[data-start]")) return;
    themed.current = true;
    audio.unlock();
    audio.play("theme_noir_minor");
  };
  return (
    <main onPointerDownCapture={onFirstTap} className="relative flex min-h-0 flex-1 flex-col items-center justify-between overflow-hidden bg-backdrop bg-[url(/assets/title/title_bg.webp)] bg-cover bg-center px-6 py-[6dvh] text-center max-sm:pb-[3dvh] short:py-3" style={backdropStyle(backdrop)}>
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[22%] w-[130vmin] -translate-x-1/2 -translate-y-1/2">
        <motion.img
          src="/assets/title/sunburst.webp"
          alt=""
          className="block h-auto w-full"
          data-sunburst
          animate={reduced ? { rotate: 0 } : { rotate: 360 }}
          transition={reduced ? { duration: 0 } : { duration: 90, repeat: Infinity, ease: "linear" }}
        />
      </div>
      <motion.h1
        className="relative mt-[2dvh] w-[min(90vw,1100px,105dvh)] short:mt-0 short:w-[min(90vw,1100px,85dvh)]"
        initial={{ scale: 0, rotate: -16 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 12 }}
      >
        <Image src={logo ?? "/assets/title/title_logo.webp"} alt={logo ? (logoAlt ?? "") : "WHODUNIT?!"} width={1478} height={380} priority className="h-auto w-full" />
      </motion.h1>
      <div className="relative flex flex-col items-center">
        <motion.p
          className="relative max-w-xl rounded-2xl border-4 border-black bg-white px-6 py-3 text-lg font-bold text-ink shadow-[6px_6px_0_#000] max-sm:max-w-80 max-sm:px-4 max-sm:py-2 max-sm:text-sm max-sm:shadow-[4px_4px_0_#000] sm:text-xl short:py-1.5 short:text-base"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.5, type: "spring", stiffness: 200 }}
        >
          {tagline}
        </motion.p>
        {saveCheckPending && (
          <p
            role="status"
            aria-live="polite"
            data-save-check
            className="relative mt-4 max-w-xl rounded-2xl border-[3px] border-black bg-yellow-100 px-5 py-2 text-base italic text-ink shadow-[4px_4px_0_#000] max-sm:max-w-80 max-sm:text-sm short:mt-2 short:py-1"
          >
            Checking the cabinet for your case file…
          </p>
        )}
        {saveCheckFailed && !saveCheckPending && (
          <p
            role="status"
            aria-live="polite"
            data-save-retry
            className="relative mt-4 max-w-xl rounded-2xl border-[3px] border-black bg-yellow-100 px-5 py-2 text-base italic text-ink shadow-[4px_4px_0_#000] max-sm:max-w-80 max-sm:text-sm short:mt-2 short:py-1"
          >
            The cabinet is stuck, detective. Your case file is still here. Try again in a moment.
          </p>
        )}
        {hasSave && onContinue && resumeNotice && (
          <p
            role="status"
            aria-live="polite"
            data-resume-notice
            className="relative mt-4 max-w-xl rounded-2xl border-[3px] border-black bg-yellow-100 px-5 py-2 text-base italic text-ink shadow-[4px_4px_0_#000] max-sm:max-w-80 max-sm:text-sm short:mt-2 short:py-1"
          >
            {resumeNotice}
          </p>
        )}
        {/* Phones held sideways: START and HOW TO PLAY share a row so both stay on screen. */}
        <div className="flex flex-col items-center short:mt-3 short:flex-row short:gap-4">
        {saveCheckFailed && onRetrySave && (
          <button
            type="button"
            data-save-retry-button
            onClick={() => {
              const audio = getAudio();
              audio.unlock();
              audio.play("ui_paper");
              onRetrySave();
            }}
            className="relative mt-4 min-h-12 cursor-pointer rounded-full border-[3px] border-black bg-white px-6 py-2 font-display text-xl tracking-widest text-ink shadow-[4px_4px_0_#000] hover:bg-yellow-100"
          >
            Try the cabinet again
          </button>
        )}
        {hasSave && onContinue && (
          <motion.button
            type="button"
            data-continue
            data-start
            data-audit-target
            disabled={saveCheckPending}
            onClick={() => {
              if (saveCheckPending) return;
              const audio = getAudio();
              audio.unlock();
              audio.play("case_open");
              onContinue();
            }}
            className="relative mt-8 cursor-pointer rounded-full border-4 border-black bg-red-500 px-10 py-4 font-display text-3xl tracking-widest text-white shadow-[6px_6px_0_#000] hover:bg-red-400 active:translate-y-1 active:shadow-[2px_2px_0_#000] max-sm:mt-5 max-sm:px-8 max-sm:py-3 max-sm:text-2xl short:mt-0 short:py-2 short:text-2xl"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={reduced ? { opacity: 1, scale: 1 } : { opacity: 1, scale: [1, 1.08, 1] }}
            whileHover={reduced ? undefined : { rotate: [0, -3, 3, 0] }}
            transition={{
              opacity: { delay: 1 },
              scale: reduced ? { duration: 0 } : { delay: 1, duration: 1.2, repeat: Infinity, ease: "easeInOut" },
            }}
          >
            [CONTINUE CASE]
          </motion.button>
        )}
        <motion.button
          type="button"
          data-start={!hasSave ? true : undefined}
          data-new-game
          data-audit-target
          disabled={saveCheckPending}
          onClick={() => {
            if (saveCheckPending) return;
            const audio = getAudio();
            audio.unlock();
            audio.play(hasSave ? "ui_paper" : "case_open");
            askOrStart();
          }}
          className={hasSave
            ? "relative mt-4 min-h-12 cursor-pointer rounded-full border-[3px] border-black bg-white px-6 py-2 font-display text-xl tracking-widest text-ink shadow-[4px_4px_0_#000] hover:bg-yellow-100 active:translate-y-1 active:shadow-[1px_1px_0_#000] max-sm:mt-3 max-sm:text-lg short:mt-0"
            : "relative mt-8 cursor-pointer rounded-full border-4 border-black bg-red-500 px-10 py-4 font-display text-3xl tracking-widest text-white shadow-[6px_6px_0_#000] hover:bg-red-400 active:translate-y-1 active:shadow-[2px_2px_0_#000] max-sm:mt-5 max-sm:px-8 max-sm:py-3 max-sm:text-2xl short:mt-0 short:py-2 short:text-2xl"}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={reduced || hasSave ? { opacity: 1, scale: 1 } : { opacity: 1, scale: [1, 1.08, 1] }}
          whileHover={reduced || hasSave ? undefined : { rotate: [0, -3, 3, 0] }}
          transition={{
            opacity: { delay: 1 },
            scale: reduced || hasSave ? { duration: 0 } : { delay: 1, duration: 1.2, repeat: Infinity, ease: "easeInOut" },
          }}
        >
          {hasSave ? "[NEW GAME]" : "[START CASE]"}
        </motion.button>
        {onHowToPlay && (
          <button
            type="button"
            data-how-to-play-button
            aria-haspopup="dialog"
            onClick={() => {
              const audio = getAudio();
              audio.unlock();
              audio.play("ui_paper");
              onHowToPlay();
            }}
            className="relative mt-4 min-h-12 cursor-pointer rounded-full border-[3px] border-black bg-white px-6 py-2 font-display text-xl tracking-widest text-ink shadow-[4px_4px_0_#000] hover:bg-yellow-100 active:translate-y-1 active:shadow-[1px_1px_0_#000] max-sm:mt-3 max-sm:text-lg short:mt-0"
          >
            <span aria-hidden>❓</span> HOW TO PLAY
          </button>
        )}
        </div>
        {confirmNew && (
          <div role="dialog" aria-modal="true" aria-labelledby="new-game-title" data-new-game-confirm className="relative z-10 mt-4 max-w-md rounded-2xl border-4 border-black bg-paper px-5 py-4 text-left text-ink shadow-[6px_6px_0_#000] max-sm:max-w-80 max-sm:px-4 max-sm:py-3">
            <p id="new-game-title" className="font-display text-xl tracking-wide">A fresh case file?</p>
            <p className="mt-2 text-sm font-semibold leading-snug">The notes on the desk will stay in the cabinet, and you&apos;ll begin the night again. This cannot be undone from here.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" data-new-game-confirm-yes className="min-h-11 cursor-pointer rounded-full border-[3px] border-black bg-red-500 px-4 py-1.5 font-display text-lg tracking-wide text-white shadow-[3px_3px_0_#000] hover:bg-red-400" onClick={() => { setConfirmNew(false); startNew(); }}>Begin a new file</button>
              <button type="button" data-new-game-confirm-no className="min-h-11 cursor-pointer rounded-full border-[3px] border-black bg-white px-4 py-1.5 font-display text-lg tracking-wide text-ink shadow-[3px_3px_0_#000] hover:bg-yellow-100" onClick={() => setConfirmNew(false)}>Keep this one</button>
            </div>
          </div>
        )}
        {nextCases.map((n) => (
          <a
            key={n.id}
            href={n.href}
            data-next-case={n.id}
            className="relative mt-4 inline-flex min-h-12 items-center rounded-full border-[3px] border-black bg-accent px-6 py-2 font-display text-xl tracking-widest text-ink shadow-[4px_4px_0_#000] hover:bg-yellow-200 max-sm:mt-3 max-sm:text-lg short:mt-2 short:min-h-11 short:py-1 short:text-base"
          >
            Next case: {n.title} →
          </a>
        ))}
        {onHowToPlay && <FirstTimePrompt />}
        <p data-save-note className="relative mt-4 max-w-md text-sm font-semibold text-yellow-100/90 max-sm:max-w-80 max-sm:text-xs short:mt-2">
          Your progress is saved automatically in this browser for 30 days.
        </p>
      </div>
    </main>
  );
}
