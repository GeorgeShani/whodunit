"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useId, useState } from "react";
import { MAX_QUESTION_CHARS } from "@/ai/interrogate-schema";
import { formatRetryWait } from "@/ai/model-down";
import { EmotionBadge } from "@/components/characters/EmotionBadge";
import { usePreloadPoses } from "@/components/characters/Portrait";
import { HowToPlayButton } from "@/components/help/HowToPlay";
import { CartoonButton } from "@/components/game/CartoonButton";
import type { AskInput } from "@/components/game/Game";
import { InterrogationStage } from "@/components/stage/InterrogationStage";
import { StressMeter } from "@/components/stress/StressMeter";
import type { ConfrontPairChip } from "@/engine/confront-caps";
import type { PublicEvidence, PublicSuspect, StageArt } from "@/engine/public-view";
import type { PublicTestimony } from "@/engine/testimony";
import type { Emotion } from "@/engine/types";
import { DialogueLog, type DialogueMessage } from "./DialogueLog";
import { ThinkingIndicator } from "./ThinkingIndicator";

type Menu = null | "suspects" | "confront";

export function InterrogationScreen({
  suspect,
  emotion,
  otherSuspects,
  evidence,
  testimonies = [],
  messages,
  pending,
  stage,
  busyWith = null,
  speaking = false,
  stress = 0,
  onAsk,
  onOpenNotebook,
  onConfront,
  confront,
  onBack,
  onRetry,
  retryWait = 0,
  onHowToPlay,
}: {
  suspect: PublicSuspect;
  emotion: Emotion;
  otherSuspects: PublicSuspect[];
  evidence: PublicEvidence[];
  /** Testimony cards (what other suspects have admitted), presentable like evidence. */
  testimonies?: PublicTestimony[];
  messages: DialogueMessage[];
  pending: boolean;
  /** Stage art (room backdrop, lightning frame, window mask); falls back to the night gradient. */
  stage?: StageArt;
  /** Someone else is mid-reply (or a search is running): controls lock, typed text is kept (#8). */
  busyWith?: string | null;
  speaking?: boolean;
  /** Engine stress 0..100 (Phase 7 meter). */
  stress?: number;
  /** Returns false if the question was not accepted (e.g. another reply is pending). */
  onAsk: (input: AskInput) => boolean;
  /** Open the notebook in "present to <name>" mode. */
  onOpenNotebook: () => void;
  /** Put this suspect face to face with another (MASTER_PLAN §32). */
  onConfront?: (otherId: string) => void;
  /** Phase 7 (3.6): per-pair chips (by the other suspect's id) and the game-wide counter, from confrontMenu. */
  confront?: { totalLeft: number; total: number; pairs: Record<string, ConfrontPairChip> };
  onBack: () => void;
  /** The model could not answer the last question (nothing was spent): ask it again. */
  onRetry?: () => void;
  /** #49: seconds before AGAIN can succeed (a breather): AGAIN stays disabled with this countdown. */
  retryWait?: number;
  /** Phones: an inline HOW TO PLAY pill by the controls (sm+ uses the fixed one). */
  onHowToPlay?: () => void;
}) {
  const [menu, setMenu] = useState<Menu>(null);
  const [text, setText] = useState("");
  const firstName = suspect.name.split(" ")[0];
  const locked = pending || Boolean(busyWith);
  const hintId = useId();
  // #12: no silent truncation; show a counter and block over-long questions instead.
  const over = text.trim().length - MAX_QUESTION_CHARS;
  // Warm every pose of this suspect so the first emotion swap doesn't flicker.
  usePreloadPoses(suspect);

  const ask = (question: string, presentedEvidenceId?: string, presentedTestimonyId?: string): boolean => {
    if (locked) return false;
    const accepted = onAsk({
      question,
      ...(presentedEvidenceId ? { presentedEvidenceId } : {}),
      ...(presentedTestimonyId ? { presentedTestimonyId } : {}),
    });
    if (accepted) setMenu(null);
    return accepted;
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[linear-gradient(180deg,var(--stage)_0%,var(--backdrop)_60%,#120a24_100%)] p-3 sm:p-4 short:p-2">
      {/* Room for the fixed mute toggle (phones) plus the HOW TO PLAY pill (sm+); the name truncates instead of wrapping (#12). */}
      <header className="mb-2 short:mb-1 flex min-w-0 items-center gap-2 pe-14 sm:mb-3 sm:gap-3 sm:pe-56">
        <CartoonButton tone="white" onClick={onBack} aria-label="Back to suspects" className="min-h-12 short:min-h-11 shrink-0 px-3 sm:px-4">
          ← <span className="max-lg:hidden">Back to suspects</span>
          <span className="lg:hidden">Back</span>
        </CartoonButton>
        <h1
          className="min-w-0 truncate font-display text-2xl tracking-wide text-accent [-webkit-text-stroke:1px_#000] drop-shadow-[2px_2px_0_#000] sm:text-4xl sm:[-webkit-text-stroke:1.5px_#000] sm:drop-shadow-[3px_3px_0_#000]"
          title={suspect.name}
        >
          <span className="max-sm:hidden">{suspect.name}</span>
          <span className="sm:hidden">{firstName}</span>
        </h1>
        <EmotionBadge emotion={emotion} className="max-sm:hidden" />
      </header>

      {/* DOM order: conversation first. Phones: stage on top; md+: conversation left, stage right (the sprite faces left, toward it). */}
      <div className="flex min-h-0 flex-1 flex-col-reverse gap-3 md:flex-row md:gap-4 short:flex-row short:gap-2">
        <section className="flex min-h-0 flex-1 flex-col gap-3 short:gap-2 short:[&_button]:text-sm" aria-label={`Questioning ${suspect.name}`}>
          <DialogueLog
            messages={messages}
            characterName={suspect.name}
            footer={pending ? <ThinkingIndicator name={firstName} seed={messages.length} /> : null}
          />

          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap short:grid short:grid-cols-3">
            <CartoonButton className="min-h-12 short:min-h-11 px-2" disabled={locked} onClick={() => ask("Where were you this evening, and what did you see?")}>
              📍 Whereabouts
            </CartoonButton>
            <CartoonButton className="min-h-12 short:min-h-11 px-2" disabled={locked} onClick={() => ask("Tell me about the victim. What were they like?")}>
              💀 The victim
            </CartoonButton>
            <CartoonButton
              className="min-h-12 short:min-h-11 px-2"
              tone={menu === "suspects" ? "violet" : "yellow"}
              disabled={locked || otherSuspects.length === 0}
              onClick={() => setMenu(menu === "suspects" ? null : "suspects")}
            >
              🕵️ Ask about…
            </CartoonButton>
            {onConfront && (
              <CartoonButton
                className="min-h-12 short:min-h-11 px-2"
                tone={menu === "confront" ? "violet" : "yellow"}
                disabled={locked || otherSuspects.length === 0}
                onClick={() => setMenu(menu === "confront" ? null : "confront")}
              >
                ⚔️ Confront…
              </CartoonButton>
            )}
            <CartoonButton className={`min-h-12 short:min-h-11 px-2 short:col-span-1 md:col-auto ${onHowToPlay ? "col-span-1 sm:col-span-2" : "col-span-2"}`} disabled={locked} onClick={onOpenNotebook} aria-haspopup="dialog">
              🔍 Present evidence
              {evidence.length + testimonies.length > 0 ? ` (${evidence.length + testimonies.length})` : ""}
            </CartoonButton>
            {/* Phones: the header has no room for the HOW TO PLAY pill, so it sits with the controls (sm+: fixed, top right). */}
            {onHowToPlay && <HowToPlayButton variant="inline" onOpen={onHowToPlay} className="min-h-12 sm:hidden" />}
          </div>

          <AnimatePresence>
            {menu && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="rounded-xl border-[3px] border-black bg-violet-900/80 p-3">
                  {menu === "confront" && (
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="text-base font-bold text-yellow-100">Bring {firstName} face to face with…</p>
                      {confront && (
                        <p className="rounded-full border-2 border-black bg-accent px-2.5 py-0.5 text-sm font-black text-ink" data-confront-total={confront.totalLeft}>
                          Face-offs left: {confront.totalLeft} of {confront.total}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {otherSuspects.map((o) => {
                      const chip = menu === "confront" ? confront?.pairs[o.id] : undefined;
                      return (
                        <CartoonButton
                          key={o.id}
                          tone="white"
                          disabled={locked || Boolean(chip?.finished)}
                          {...(menu === "confront" ? { "data-confront-with": o.id } : {})}
                          {...(chip ? { "data-confront-chip": chip.finished ? "finished" : `${chip.used}/${chip.max}` } : {})}
                          onClick={() => (menu === "confront" ? onConfront?.(o.id) : ask(`What can you tell me about ${o.name}?`))}
                        >
                          {o.name}
                          {chip && (
                            <span className={`ms-2 rounded-full border-2 border-black px-2 py-0.5 text-sm font-black ${chip.finished ? "bg-neutral-300" : "bg-yellow-100"}`}>
                              {chip.finished ? "finished" : `${chip.used}/${chip.max} used`}
                            </span>
                          )}
                        </CartoonButton>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {busyWith && (
            <p role="status" className="rounded-lg border-2 border-black bg-yellow-100 px-3 py-1.5 text-base font-bold text-ink">
              ⏳ {busyWith}. Your question will keep.
            </p>
          )}

          <form
            className="flex flex-col gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const q = text.trim();
              if (!q || locked || over > 0) return;
              // Only clear the box once the question has actually been accepted (#8).
              if (ask(q)) setText("");
            }}
          >
            <div className="flex gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={onRetry && !text ? (retryWait > 0 ? `AGAIN in ${formatRetryWait(retryWait)}…` : "Tap AGAIN, or type another…") : `Ask ${firstName} anything…`}
                aria-label={`Ask ${suspect.name} a question`}
                aria-describedby={hintId}
                aria-invalid={over > 0 || undefined}
                data-autofocus
                className="min-h-12 short:min-h-11 min-w-0 flex-1 rounded-xl border-[3px] border-black bg-white px-4 py-2 text-base font-medium text-ink shadow-[4px_4px_0_#000] focus:bg-yellow-50 aria-invalid:bg-red-50"
              />
              {onRetry && !text.trim() ? (
                <CartoonButton type="button" tone="yellow" data-model-retry data-retry-wait={retryWait > 0 ? retryWait : undefined} aria-label={retryWait > 0 ? `Ask again in ${formatRetryWait(retryWait)}` : "Ask again"} className="min-h-12 short:min-h-11 px-4 text-base tabular-nums" disabled={locked || retryWait > 0} onClick={onRetry}>
                  ↻ AGAIN{retryWait > 0 ? ` ${formatRetryWait(retryWait)}` : ""}
                </CartoonButton>
              ) : (
                <CartoonButton type="submit" tone="red" className="min-h-12 short:min-h-11 px-5 text-base" disabled={locked || !text.trim() || over > 0}>
                  ASK!
                </CartoonButton>
              )}
            </div>
            <p
              id={hintId}
              aria-live="polite"
              className={`px-1 text-right text-sm font-bold ${over > 0 ? "text-red-300" : "text-yellow-100/70"}`}
            >
              {over > 0
                ? `Question too long: trim ${over} character${over === 1 ? "" : "s"} (max ${MAX_QUESTION_CHARS}).`
                : text.length >= MAX_QUESTION_CHARS * 0.8
                  ? `${text.trim().length}/${MAX_QUESTION_CHARS}`
                  : ""}
            </p>
          </form>
        </section>

        <div className="kb-hide relative flex h-[calc(var(--app-h)*0.34)] shrink-0 md:h-auto md:flex-[1.15] short:h-auto short:flex-[0.55]">
          <InterrogationStage
            art={stage}
            actors={[{ suspect, emotion, speaking, pending }]}
            className="h-full w-full rounded-2xl border-4 border-black shadow-[6px_6px_0_#000]"
          />
          <StressMeter value={stress} name={suspect.name} className="absolute left-2 top-2 w-32 sm:w-52" />
          {/* Phones: the mood badge rides on the stage (the header has no room for it next to the name). */}
          <EmotionBadge emotion={emotion} className="absolute right-2 top-2 z-10 sm:hidden" />
        </div>
      </div>
    </main>
  );
}
