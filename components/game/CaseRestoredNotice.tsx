"use client";

/**
 * Shown once after Continue: the cabinet kept the notebook and progress; conversations start fresh.
 * Rendered inside the suspects screen, after the HUD pad, so How to Play and mute never cover the text.
 */
export function CaseRestoredNotice({
  clues,
  testimonies,
  searched,
  onDismiss,
}: {
  clues: number;
  testimonies: number;
  searched: number;
  onDismiss?: () => void;
}) {
  const clueBit = `${clues} clue${clues === 1 ? "" : "s"}`;
  const talkBit = testimonies > 0 ? `, ${testimonies} testimony card${testimonies === 1 ? "" : "s"}` : "";
  const roomBit = searched > 0 ? `, ${searched} room${searched === 1 ? "" : "s"} searched` : "";
  return (
    <div
      role="status"
      aria-live="polite"
      data-case-restored
      className="mx-0 mt-1 w-full max-w-3xl self-center rounded-2xl border-[3px] border-black bg-yellow-100 px-5 py-2 text-center text-base font-semibold text-ink shadow-[4px_4px_0_#000] max-sm:text-sm"
    >
      Case restored. Your notebook still holds {clueBit}
      {talkBit}
      {roomBit}. Conversations start fresh; the notes themselves are still here.
      {onDismiss && (
        <button
          type="button"
          data-case-restored-dismiss
          className="ms-2 inline-flex min-h-11 min-w-11 items-center justify-center px-2 underline"
          onClick={onDismiss}
        >
          Right you are
        </button>
      )}
    </div>
  );
}
