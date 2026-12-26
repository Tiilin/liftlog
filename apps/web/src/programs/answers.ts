import { useSyncExternalStore } from "react";
import type { ProgramDays, ProgramGoal } from "../data/programs";

/** The answers so far. Kept while the app is open, so a detour to edit a place comes back to the same program. */
export interface Draft {
  goal?: ProgramGoal;
  days?: ProgramDays;
  placeId?: string;
  /** Days trained somewhere else: day number to place id. */
  elsewhere: Record<number, string>;
  /** Exercises swapped by hand, by day, place and slot. */
  swaps: Record<string, string>;
}
const EMPTY: Draft = { elsewhere: {}, swaps: {} };
let draft = EMPTY;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useDraft = () => useSyncExternalStore(subscribe, () => draft);
export function updateDraft(patch: Partial<Draft> | null) {
  draft = patch ? { ...draft, ...patch } : EMPTY;
  listeners.forEach((l) => l());
}
