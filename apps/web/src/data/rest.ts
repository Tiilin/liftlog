import { useLiveQuery } from "dexie-react-hooks";
import { z } from "zod";
import type { LiftlogDB } from "./db";

/**
 * Rest timer. The timer is an end timestamp persisted in IndexedDB, never an
 * interval counter, so it stays correct when the screen sleeps, the app is
 * backgrounded or reloaded (SPEC step 3).
 */

export const DEFAULT_REST_SECONDS = 120;
export const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300] as const;

const TIMER_KEY = "rest.timer";
const DEFAULT_KEY = "settings.defaultRest";
const exerciseKey = (exerciseId: string) => `rest.exercise.${exerciseId}`;
const workoutExerciseKey = (workoutExerciseId: string) => `rest.we.${workoutExerciseId}`;

/** The exercise in a workout that a rest belongs to. */
export type RestTarget = { id: string; workoutId: string; exerciseId: string };

export const restTimerSchema = z.object({
  workoutId: z.string(),
  exerciseId: z.string(),
  startedAt: z.number(),
  endsAt: z.number(),
});
export type RestTimer = z.infer<typeof restTimerSchema>;

type Now = () => number;

export async function getDefaultRest(db: LiftlogDB): Promise<number> {
  const v = (await db.meta.get(DEFAULT_KEY))?.value;
  return v === undefined ? DEFAULT_REST_SECONDS : Number(v);
}

export async function setDefaultRest(db: LiftlogDB, seconds: number) {
  await db.meta.put({ key: DEFAULT_KEY, value: String(seconds) });
}

/** Rest for an exercise: its own setting if any, else the default. 0 = off. */
export async function getRestSeconds(db: LiftlogDB, exerciseId: string): Promise<number> {
  const own = (await db.meta.get(exerciseKey(exerciseId)))?.value;
  return own === undefined ? getDefaultRest(db) : Number(own);
}

export async function setRestSeconds(db: LiftlogDB, exerciseId: string, seconds: number) {
  await db.meta.put({ key: exerciseKey(exerciseId), value: String(seconds) });
}

/** The rest the routine sets for this exercise, when the workout was started from one. */
async function routineRest(db: LiftlogDB, t: RestTarget): Promise<number | null> {
  const workout = await db.workouts.get(t.workoutId);
  if (!workout?.routineId) return null;
  const re = await db.routineExercises
    .where("routineId")
    .equals(workout.routineId)
    .filter((r) => r.deletedAt === null && r.exerciseId === t.exerciseId && r.restSeconds != null)
    .first();
  return re?.restSeconds ?? null;
}

/**
 * Rest for an exercise in a workout: a rest chosen during this workout, else the routine's,
 * else the exercise's own (last chosen on this device), else the default. 0 = off.
 */
export async function getWorkoutRest(db: LiftlogDB, t: RestTarget): Promise<number> {
  const chosen = (await db.meta.get(workoutExerciseKey(t.id)))?.value;
  if (chosen !== undefined) return Number(chosen);
  return (await routineRest(db, t)) ?? getRestSeconds(db, t.exerciseId);
}

/** Chosen during a workout: applies to this workout and is remembered for the exercise. */
export async function setWorkoutRest(db: LiftlogDB, t: RestTarget, seconds: number) {
  await db.meta.bulkPut([
    { key: workoutExerciseKey(t.id), value: String(seconds) },
    { key: exerciseKey(t.exerciseId), value: String(seconds) },
  ]);
}

export async function getTimer(db: LiftlogDB): Promise<RestTimer | null> {
  const raw = (await db.meta.get(TIMER_KEY))?.value;
  if (!raw) return null;
  const parsed = restTimerSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

async function saveTimer(db: LiftlogDB, t: RestTimer) {
  await db.meta.put({ key: TIMER_KEY, value: JSON.stringify(t) });
}

/** Start (or restart) the rest timer after a completed set. Returns null when rest is off. */
export async function startRest(db: LiftlogDB, target: RestTarget, now: Now = Date.now) {
  const { workoutId, exerciseId } = target;
  const seconds = await getWorkoutRest(db, target);
  if (seconds <= 0) {
    await clearTimer(db);
    return null;
  }
  const t = { workoutId, exerciseId, startedAt: now(), endsAt: now() + seconds * 1000 };
  await saveTimer(db, t);
  return t;
}

/** Add or remove time; never below "now". */
export async function adjustTimer(db: LiftlogDB, deltaSeconds: number, now: Now = Date.now) {
  const t = await getTimer(db);
  if (!t) return;
  await saveTimer(db, { ...t, endsAt: Math.max(now(), t.endsAt + deltaSeconds * 1000) });
}

export async function clearTimer(db: LiftlogDB) {
  await db.meta.delete(TIMER_KEY);
}

export function remainingMs(t: RestTimer, now: number) {
  return Math.max(0, t.endsAt - now);
}

export function useTimer(db: LiftlogDB) {
  return useLiveQuery(() => getTimer(db), [db], null);
}

/** The warning beep plays when this much rest is left (issue #10). */
export const WARNING_MS = 10_000;
/** Timers this short (in total, after adjustments) get no warning: it would come almost at once. */
export const WARNING_MIN_TOTAL_MS = 15_000;

/**
 * Whether the "10 seconds left" beep is due now. Computed from the stored end time, like the
 * timer itself, so +/- adjustments move it. Fires once per timer: `warnedFor` is the
 * `startedAt` of the timer that already warned.
 */
export function shouldWarn(t: RestTimer, now: number, warnedFor: number | null): boolean {
  if (warnedFor === t.startedAt) return false;
  if (t.endsAt - t.startedAt <= WARNING_MIN_TOTAL_MS) return false;
  const left = remainingMs(t, now);
  return left > 0 && left <= WARNING_MS;
}
