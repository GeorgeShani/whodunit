"use client";

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { NewLeadToast } from "@/components/progress/NewLeadToast";
import type { PublicProgress } from "@/engine/progress";

export type LeadToastLead = PublicProgress["leads"][number];

/** Leads that opened or closed in this progress payload (the same filter Game used when it owned the queue). */
export function leadsToAnnounce(p: PublicProgress): LeadToastLead[] {
  return p.leads.filter((l) => p.newLeadIds.includes(l.id));
}

type LeadToastApi = {
  pushLeads: (leads: LeadToastLead[]) => void;
  clearLeads: () => void;
  setSuppressed: (suppressed: boolean) => void;
};

const LeadToastContext = createContext<LeadToastApi | null>(null);

const subscribeNoop = () => () => {};
const stageOrBody = (): HTMLElement => document.querySelector<HTMLElement>(".stage") ?? document.body;

export function useLeadToasts(): LeadToastApi {
  const ctx = useContext(LeadToastContext);
  if (!ctx) throw new Error("useLeadToasts must be used within LeadToastHost");
  return ctx;
}

/**
 * Global host for the NEW LEAD sting. Mount once at the game root; existing triggers
 * (`applyProgress`) push into this context. The toast is portaled to `.stage` itself, so it
 * is never inside a Framer Motion screen layer, whose scale animation was dragging the
 * toast sideways before it settled, while the stage's overlays still stack above it.
 */
export function LeadToastHost({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<LeadToastLead[]>([]);
  const [suppressed, setSuppressed] = useState(false);
  // The portal target: `.stage`, not document.body. The toast leaves the screen-transition layers (whose scale
  // animation dragged it sideways) but stays inside the stage's stacking context, so overlays such as the Notebook
  // and How to Play still cover it, exactly as before. `.stage` is the containing block for `fixed`.
  // Read through useSyncExternalStore: null on the server, the element once hydrated on the client.
  const mount = useSyncExternalStore(subscribeNoop, stageOrBody, () => null);

  const pushLeads = useCallback((leads: LeadToastLead[]) => {
    if (!leads.length) return;
    setQueue((q) => [...q, ...leads]);
  }, []);
  const clearLeads = useCallback(() => setQueue([]), []);
  const value = useMemo(() => ({ pushLeads, clearLeads, setSuppressed }), [pushLeads, clearLeads]);

  const toast = <NewLeadToast lead={suppressed ? null : (queue[0] ?? null)} onDone={() => setQueue((q) => q.slice(1))} />;

  return (
    <LeadToastContext.Provider value={value}>
      {children}
      {mount ? createPortal(toast, mount) : null}
    </LeadToastContext.Provider>
  );
}
