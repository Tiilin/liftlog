import { z } from "zod";
import type { LiftlogDB } from "./db";
import { json, localSetting, number } from "./local-setting";

/**
 * Rest timer. The timer is an end timestamp persisted in IndexedDB, never an
 * interval counter, so it stays correct when the screen sleeps, the app is
 * backgrounded or reloaded (SPEC step 3).
 */

export const DEFAULT_REST_SECONDS = 120;
export const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300] as const;

const defaultRest = localSetting("settings.defaultRest", DEFAULT_REST_SECONDS, number());
/** The rest last chosen for an exercise; null = never chosen. */
const exerciseRest = (exerciseId: string) => localSetting(`rest.exercise.${exerciseId}`, null, number());
/** The rest chosen for an exercise during one workout. */
const workoutExerciseRest = (workoutExerciseId: string) => localSetting(`rest.we.${workoutExerciseId}`, null, number());

/** The exercise in a workout that a rest belongs to. */
export type RestTarget = { id: string; workoutId: string; exerciseId: string };

export const restTimerSchema = z.object({
  workoutId: z.string(),
  exerciseId: z.string(),
  startedAt: z.number(),
  endsAt: z.number(),
});
export type RestTimer = z.infer<typeof restTimerSchema>;
const timer = localSetting("rest.timer", null, json(restTimerSchema));

type Now = () => number;

export const getDefaultRest = (db: LiftlogDB): Promise<number> => defaultRest.get(db);
export const setDefaultRest = (db: LiftlogDB, seconds: number) => defaultRest.set(seconds, db);

/** Rest for an exercise: its own setting if any, else the default. 0 = off. */
export async function getRestSeconds(db: LiftlogDB, exerciseId: string): Promise<number> {
  return (await exerciseRest(exerciseId).get(db)) ?? getDefaultRest(db);
}

export const setRestSeconds = (db: LiftlogDB, exerciseId: string, seconds: number) => exerciseRest(exerciseId).set(seconds, db);

/** The rest the routine sets for this exercise, when the workout or the part it is in was started from one. */
async function routineRest(db: LiftlogDB, t: RestTarget): Promise<number | null> {
  const workout = await db.workouts.get(t.workoutId);
  const partId = workout?.session ? (await db.workoutExercises.get(t.id))?.partId : null;
  const routineId = workout?.session?.parts.find((p) => p.id === partId)?.routineId ?? workout?.routineId;
  if (!routineId) return null;
  const re = await db.routineExercises
    .where("routineId")
    .equals(routineId)
    .filter((r) => r.deletedAt === null && r.exerciseId === t.exerciseId && r.restSeconds != null)
    .first();
  return re?.restSeconds ?? null;
}

/**
 * Rest for an exercise in a workout: a rest chosen during this workout, else the routine's,
 * else the exercise's own (last chosen on this device), else the default. 0 = off.
 */
export async function getWorkoutRest(db: LiftlogDB, t: RestTarget): Promise<number> {
  return (await workoutExerciseRest(t.id).get(db)) ?? (await routineRest(db, t)) ?? getRestSeconds(db, t.exerciseId);
}

/** The rest a plan asks for, in a workout that has no routine to look it up in. */
export const planRest = (db: LiftlogDB, workoutExerciseId: string, seconds: number) => workoutExerciseRest(workoutExerciseId).set(seconds, db);

/** Chosen during a workout: applies to this workout and is remembered for the exercise. */
export async function setWorkoutRest(db: LiftlogDB, t: RestTarget, seconds: number) {
  await db.transaction("rw", db.meta, async () => {
    await workoutExerciseRest(t.id).set(seconds, db);
    await exerciseRest(t.exerciseId).set(seconds, db);
  });
}

export const getTimer = (db: LiftlogDB): Promise<RestTimer | null> => timer.get(db);

/** Start (or restart) the rest timer after a completed set. Returns null when rest is off. */
export async function startRest(db: LiftlogDB, target: RestTarget, now: Now = Date.now) {
  const { workoutId, exerciseId } = target;
  const seconds = await getWorkoutRest(db, target);
  if (seconds <= 0) {
    await clearTimer(db);
    return null;
  }
  const t = { workoutId, exerciseId, startedAt: now(), endsAt: now() + seconds * 1000 };
  await timer.set(t, db);
  return t;
}

/** Add or remove time; never below "now". */
export async function adjustTimer(db: LiftlogDB, deltaSeconds: number, now: Now = Date.now) {
  const t = await getTimer(db);
  if (!t) return;
  await timer.set({ ...t, endsAt: Math.max(now(), t.endsAt + deltaSeconds * 1000) }, db);
}

export const clearTimer = (db: LiftlogDB) => timer.clear(db);

export function remainingMs(t: RestTimer, now: number) {
  return Math.max(0, t.endsAt - now);
}

export function useTimer(db: LiftlogDB) {
  return timer.use(db);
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
