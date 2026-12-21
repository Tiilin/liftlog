import { useLiveQuery } from "dexie-react-hooks";
import { z } from "zod";
import type { LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";

/**
 * Timer for timed sets (plank, cardio). Like the rest timer it's a start timestamp in
 * IndexedDB, not a counter, so it stays right when the screen sleeps or the app reloads.
 * With a target it counts down; without one it's a stopwatch. One at a time.
 */

export const setTimerSchema = z.object({
  setId: z.string(),
  startedAt: z.number(),
  /** Seconds to count down from; null = stopwatch. */
  targetSeconds: z.number().int().positive().nullable(),
});
export type SetTimer = z.infer<typeof setTimerSchema>;
const timer = localSetting("set.timer", null, json(setTimerSchema));

export const getSetTimer = (db: LiftlogDB): Promise<SetTimer | null> => timer.get(db);

/** Undefined until the first read is done. */
export function useSetTimer(db: LiftlogDB): SetTimer | null | undefined {
  return useLiveQuery(() => getSetTimer(db), []);
}

export async function startSetTimer(db: LiftlogDB, setId: string, targetSeconds: number | null, now = Date.now()) {
  const t: SetTimer = { setId, startedAt: now, targetSeconds: targetSeconds && targetSeconds > 0 ? targetSeconds : null };
  await timer.set(t, db);
}

/**
 * Stop the timer for `setId` and return the seconds to record (the target if it ran out,
 * else the time so far). Returns null if that set's timer isn't running – so two callers
 * racing to finish the same set only record it once.
 */
export async function finishSetTimer(db: LiftlogDB, setId: string, now = Date.now()): Promise<number | null> {
  return db.transaction("rw", db.meta, async () => {
    const t = await getSetTimer(db);
    if (!t || t.setId !== setId) return null;
    await timer.clear(db);
    const elapsed = Math.max(1, Math.round((now - t.startedAt) / 1000));
    return t.targetSeconds ? Math.min(elapsed, t.targetSeconds) : elapsed;
  });
}

export const cancelSetTimer = (db: LiftlogDB) => timer.clear(db);

/** Seconds shown: remaining for a countdown, elapsed for a stopwatch. */
export function timerDisplay(t: SetTimer, now = Date.now()): { seconds: number; done: boolean } {
  const elapsed = Math.floor((now - t.startedAt) / 1000);
  if (!t.targetSeconds) return { seconds: elapsed, done: false };
  const left = t.targetSeconds - elapsed;
  return { seconds: Math.max(0, left), done: left <= 0 };
}
