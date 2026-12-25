"use client";

import { useEffect, useState, type ReactNode } from "react";
import { loadSavePointer, readTokenFallback } from "@/lib/game-session";
import { isOpened, isUnlocked, markOpened, markSolved, readOpened, readSolved } from "@/lib/solved-store";
import type { ResumeResponseBody } from "@/engine/resume-schema";
import { LockedScreen } from "./LockedScreen";
import type { UnlockLink } from "./unlock";

/**
 * Phase 10 (3.8): mounts the game only once this browser has solved every case in `unlockedBy`. The page is static,
 * so storage is read after hydration: a neutral splash until then (no flash of the game), then the game or the
 * locked teaser. No `unlockedBy`: the game renders at once (the first case is never gated). An in-progress saved game
 * is untouched; the gate only decides whether to mount it.
 *
 * Q17: if a required case's save in this browser is a recorded win, restore the solved flag. Players who lost
 * storage can still open the case from the sealed screen after a light confirmation.
 */
export function CaseGate({
  unlockedBy,
  requires,
  title,
  tagline,
  backdrop,
  caseId,
  children,
}: {
  unlockedBy: readonly string[];
  requires: UnlockLink[];
  title: string;
  tagline: string;
  backdrop?: string;
  /** This page's case id, so "open anyway" can be remembered. Optional: falls back to the first unlock link's href. */
  caseId?: string;
  children: ReactNode;
}) {
  const gated = unlockedBy.length > 0;
  const [state, setState] = useState<"checking" | "open" | "locked">(gated ? "checking" : "open");
  const openedId = caseId ?? requires[0]?.id ?? "sealed";
  /* eslint-disable react-hooks/set-state-in-effect -- one-shot read of an external store after hydration */
  useEffect(() => {
    if (!gated) return;
    let cancelled = false;
    const openIfReady = () => isUnlocked(unlockedBy, readSolved()) || isOpened(openedId, readOpened());
    if (openIfReady()) {
      setState("open");
      return;
    }
    const needsCabinet = unlockedBy.some((id) => {
      const { pointer, legacyToken } = loadSavePointer(id);
      return Boolean(pointer || legacyToken || readTokenFallback(id));
    });
    if (!needsCabinet) {
      setState("locked");
      return;
    }
    void (async () => {
      for (const id of unlockedBy) {
        const { pointer, legacyToken } = loadSavePointer(id);
        const leftover = legacyToken ?? readTokenFallback(id);
        if (!pointer && !leftover) continue;
        try {
          const res = await fetch("/api/resume", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ caseId: id, ...(pointer ? { gameId: pointer.gameId } : {}), ...(leftover ? { stateToken: leftover } : {}) }),
          });
          const json = (await res.json()) as ResumeResponseBody;
          if (cancelled) return;
          if (res.ok && (json.closed?.outcome === "won" || json.snapshot?.outcome === "won")) markSolved(id);
        } catch {
          /* cabinet stuck: stay locked unless they open anyway */
        }
      }
      if (!cancelled) setState(openIfReady() ? "open" : "locked");
    })();
    return () => {
      cancelled = true;
    };
  }, [gated, unlockedBy, openedId]);
  /* eslint-enable react-hooks/set-state-in-effect */
  if (state === "open") return <>{children}</>;
  return (
    <div className="stage">
      <div className="absolute inset-0 flex flex-col" data-screen={state === "locked" ? "locked" : "checking"}>
        {state === "locked" ? (
          <LockedScreen
            title={title}
            tagline={tagline}
            requires={requires}
            {...(backdrop ? { backdrop } : {})}
            onOpenAnyway={() => {
              markOpened(openedId);
              setState("open");
            }}
          />
        ) : (
          <main data-case-gate-checking aria-busy="true" className="flex min-h-0 flex-1 bg-backdrop" />
        )}
      </div>
    </div>
  );
}
