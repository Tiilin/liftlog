import type { LiftlogDB } from "./db";
import { finishedRoutineWorkouts } from "./routines";

/** A routine not trained for this long isn't part of the rotation any more. */
const ROTATION_DAYS = 28;

export interface RoutineHistory {
  id: string;
  createdAt: string;
  /** When it was last done, and how long that took. */
  last: { startedAt: string; ms: number } | null;
}

/**
 * The routine to do next: the one in the current rotation that was done longest ago. A new routine
 * that hasn't been done yet goes first. Null when nothing has been trained or made lately.
 */
export function nextRoutine<T extends RoutineHistory>(routines: readonly T[], now: Date): T | null {
  const since = new Date(now.getTime() - ROTATION_DAYS * 86_400_000).toISOString();
  const [next] = routines
    .filter((r) => (r.last?.startedAt ?? r.createdAt) >= since)
    // The sort is stable, so the days of a new program keep their order.
    .sort((a, b) => (a.last?.startedAt ?? "").localeCompare(b.last?.startedAt ?? ""));
  return next ?? null;
}

export async function routineHistory(db: LiftlogDB, routine: { id: string; createdAt: string }): Promise<RoutineHistory> {
  const w = (await finishedRoutineWorkouts(db, routine.id))[0];
  return { id: routine.id, createdAt: routine.createdAt, last: w ? { startedAt: w.startedAt, ms: Date.parse(w.finishedAt!) - Date.parse(w.startedAt) } : null };
}
