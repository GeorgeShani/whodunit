"use client";

import { useRef, useState } from "react";
import { backdropStyle } from "@/components/game/backdrop";
import { useModal } from "@/components/ui/use-modal";
import type { UnlockLink } from "./unlock";

/**
 * Phase 10 (3.8): a case that is still sealed. A real, indexable teaser (title and tagline), the case it waits on,
 * and a way to go and play that one. A clearly secondary "open anyway" path (Q17) lets a returning player in
 * without spoiling the case; Play stays the intended first step.
 */
export function LockedScreen({
  title,
  tagline,
  requires,
  backdrop,
  onOpenAnyway,
}: {
  title: string;
  tagline: string;
  requires: UnlockLink[];
  backdrop?: string;
  onOpenAnyway?: () => void;
}) {
  const names = requires.map((r) => r.title);
  const list = names.length <= 1 ? (names[0] ?? "the first case") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const [confirm, setConfirm] = useState(false);
  return (
    <main
      data-case-locked
      className="screen-scroll flex min-h-0 flex-1 flex-col items-center justify-center gap-6 bg-backdrop bg-cover bg-center px-5 py-10 text-center short:justify-start short:gap-3 short:pb-4 short:pt-16"
      style={backdropStyle(backdrop)}
    >
      <p className="rotate-[-4deg] rounded-md border-4 border-black bg-red-500 px-4 py-1 font-display text-2xl tracking-widest text-white shadow-[4px_4px_0_#000] sm:text-3xl">
        🔒 CASE SEALED
      </p>
      <h1
        data-autofocus
        tabIndex={-1}
        className="max-w-3xl text-balance font-display text-[clamp(2rem,8vw,3.75rem)] leading-none tracking-wide text-accent [-webkit-text-stroke:2px_#000] drop-shadow-[4px_4px_0_#000]"
      >
        {title}
      </h1>
      <p className="max-w-xl rounded-2xl border-4 border-black bg-white px-5 py-3 text-lg font-bold text-ink shadow-[6px_6px_0_#000] max-sm:text-base">
        {tagline}
      </p>
      <p className="max-w-xl rounded-2xl border-[3px] border-black bg-amber-100 px-5 py-3 text-lg font-semibold italic text-ink shadow-[4px_4px_0_#000] max-sm:text-base">
        &ldquo;Not so fast, detective. This file stays sealed until you&apos;ve cracked {list}. Close that one first, and it&apos;s yours.&rdquo;
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {requires.map((r) => (
          <a
            key={r.id}
            href={r.href}
            data-locked-play={r.id}
            className="inline-flex min-h-14 items-center rounded-xl border-[3px] border-black bg-red-500 px-6 py-2 font-display text-2xl tracking-widest text-white shadow-[4px_4px_0_#000] hover:bg-red-400"
          >
            PLAY {r.title.toUpperCase()}
          </a>
        ))}
      </div>
      {onOpenAnyway && !confirm && (
        <button
          type="button"
          data-locked-open-anyway
          onClick={() => setConfirm(true)}
          className="min-h-11 cursor-pointer rounded-full border-[3px] border-black bg-white px-5 py-1.5 font-display text-lg tracking-wide text-ink shadow-[3px_3px_0_#000] hover:bg-yellow-100"
        >
          I&apos;ve already solved {list} — open this case anyway
        </button>
      )}
      {onOpenAnyway && confirm && <OpenAnywayConfirm list={list} onConfirm={onOpenAnyway} onCancel={() => setConfirm(false)} />}
    </main>
  );
}

function OpenAnywayConfirm({ list, onConfirm, onCancel }: { list: string; onConfirm: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, { onClose: onCancel });
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="open-anyway-title" data-open-anyway-confirm className="max-w-md rounded-2xl border-4 border-black bg-paper px-5 py-4 text-left text-ink shadow-[6px_6px_0_#000] max-sm:max-w-80">
      <p id="open-anyway-title" className="font-display text-xl tracking-wide">Open this file anyway?</p>
      <p className="mt-2 text-sm font-semibold leading-snug">
        The usual path is to close {list} first. If you already did, on another device or after clearing this browser, you can open this case now. Nothing here gives the answer away.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-open-anyway-yes className="min-h-11 cursor-pointer rounded-full border-[3px] border-black bg-red-500 px-4 py-1.5 font-display text-lg tracking-wide text-white shadow-[3px_3px_0_#000] hover:bg-red-400" onClick={onConfirm}>
          Open the case
        </button>
        <button type="button" data-open-anyway-no className="min-h-11 cursor-pointer rounded-full border-[3px] border-black bg-white px-4 py-1.5 font-display text-lg tracking-wide text-ink shadow-[3px_3px_0_#000] hover:bg-yellow-100" onClick={onCancel}>
          Keep it sealed
        </button>
      </div>
    </div>
  );
}
