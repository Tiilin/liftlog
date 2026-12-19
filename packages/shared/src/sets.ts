import type { SetType } from "./enums";

/**
 * The rules for which sets count, shared by the app and the MCP tools so totals agree
 * everywhere (workout cards, detail page, profile, badges, Claude).
 */
export interface SetLike {
  setType: SetType;
  weightKg: number | null;
  reps: number | null;
  /** ISO string in the app, Date in the API: anything non-null means completed. */
  completedAt: string | Date | null;
  deletedAt?: string | Date | null;
}

/** A completed, non-deleted set that isn't a warm-up. Only these count in totals, records and charts. */
export function isWorkingSet(s: SetLike): boolean {
  return s.setType !== "warmup" && s.completedAt != null && s.deletedAt == null;
}

/** Weight × reps of one set, or null without both (weight & distance sets have no reps, so carries never count). */
export function setVolume(s: Pick<SetLike, "weightKg" | "reps">): number | null {
  return s.weightKg != null && s.reps != null ? s.weightKg * s.reps : null;
}

/** "Total lifted": weight × reps summed over the working sets. */
export function workoutVolume(sets: readonly SetLike[]): number {
  let kg = 0;
  for (const s of sets) if (isWorkingSet(s)) kg += setVolume(s) ?? 0;
  return kg;
}
