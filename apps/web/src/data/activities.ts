import { ACTIVITY_EXERCISES, formatKg, isWorkingSet, newSetRow, newWorkoutExerciseRow, newWorkoutRow, type Exercise, type Workout, type WorkoutSet } from "@liftlog/shared";
import { z } from "zod";
import type { LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";
import { getActiveWorkout, getPreviousSets, listSets, listWorkoutExercises } from "./workouts";

/**
 * Running, riding, swimming and other activities done against the clock: start it, stop it, type in the
 * distance. Saved as a normal workout with one exercise and one set, so the weekly goal, streak,
 * calendar, history and friends count it like any other workout.
 */

export const ACTIVITIES = [
  { slug: "Running_Outdoor", label: "Run", icon: "run", rate: "pace" },
  { slug: "Trail_Running_Walking", label: "Trail run", icon: "trail", rate: "pace" },
  { slug: "Mountain_Biking", label: "Mountain bike", icon: "mountain", rate: "speed" },
  { slug: "Bicycling", label: "Ride", icon: "bike", rate: "speed" },
  { slug: "Walking_Outdoor", label: "Walk", icon: "walk", rate: "pace" },
  { slug: "Swimming_Pool", label: "Pool swim", icon: "swim", rate: "per100" },
  { slug: "Swimming_Open_Water", label: "Open water swim", icon: "waves", rate: "per100" },
  { slug: "Cross_Country_Skiing", label: "Cross-country ski", icon: "snow", rate: "speed" },
  { slug: "Roller_Skiing", label: "Roller ski", icon: "rollerSki", rate: "speed" },
  { slug: "SkiErg", label: "SkiErg", icon: "skiErg", rate: "pace" },
] as const;
export type Activity = (typeof ACTIVITIES)[number];

export const activityFor = (exercise: Pick<Exercise, "slug"> | undefined): Activity | null => ACTIVITIES.find((a) => a.slug === exercise?.slug) ?? null;

/** Logged under Activity instead of listed with the exercises. A machine is both. */
export const onlyActivity = (exercise: Pick<Exercise, "slug"> | undefined): boolean => activityFor(exercise) !== null && exercise?.slug !== "SkiErg";

/**
 * The activity a workout is, or null for a normal one: also for a run among other exercises, in
 * several sets, or from a routine.
 */
export function activityOf<S>(workout: Pick<Workout, "routineId">, blocks: readonly { exercise: Pick<Exercise, "slug"> | undefined; sets: readonly S[] }[]): { activity: Activity; set: S } | null {
  if (workout.routineId || blocks.length !== 1 || blocks[0]!.sets.length !== 1) return null;
  const activity = activityFor(blocks[0]!.exercise);
  return activity && { activity, set: blocks[0]!.sets[0]! };
}

/** The most that can be typed in, to catch metres entered as kilometres and slips in the hours. */
export const MAX_DISTANCE_KM = 1000;
export const MAX_HOURS = 100;

/**
 * The clock of the running activity: timestamps, not a counter, so it stays right with the phone
 * locked or the app closed. `runningSince` is null while paused.
 */
const clockSchema = z.object({ workoutId: z.string(), runningSince: z.number().nullable(), beforeMs: z.number() });
export type ActivityClock = z.infer<typeof clockSchema>;
const clock = localSetting<ActivityClock, null>("activity.clock", null, json(clockSchema));

export const getActivityClock = (db: LiftlogDB) => clock.get(db);
export const clockMs = (c: ActivityClock, now = Date.now()) => c.beforeMs + (c.runningSince === null ? 0 : Math.max(0, now - c.runningSince));
export const pauseClock = (db: LiftlogDB, c: ActivityClock, now = Date.now()) => clock.set({ ...c, runningSince: null, beforeMs: clockMs(c, now) }, db);
export const resumeClock = (db: LiftlogDB, c: ActivityClock, now = Date.now()) => (c.runningSince === null ? clock.set({ ...c, runningSince: now }, db) : Promise.resolve());
export const clearClock = (db: LiftlogDB) => clock.clear(db);

/** What was planned for the activity in progress, to look at on the way. */
const planSchema = z.object({ workoutId: z.string(), name: z.string(), steps: z.array(z.object({ amount: z.string(), text: z.string() })) });
export type ActivityPlan = z.infer<typeof planSchema>;
export const activityPlan = localSetting<ActivityPlan, null>("activity.plan", null, json(planSchema));

/**
 * The exercise behind each activity. Run, mountain bike, walk and swims come with the app until the
 * library has been fetched, which takes a while when the server is asleep (issue #166).
 */
export async function activityExercises(db: LiftlogDB): Promise<{ activity: Activity; exercise: Exercise }[]> {
  const rows = await db.exercises.filter((e) => !e.isCustom && !e.deletedAt && activityFor(e) !== null).toArray();
  const bySlug = new Map([...ACTIVITY_EXERCISES.map(fromApp), ...rows].map((e) => [e.slug, e]));
  return ACTIVITIES.flatMap((activity) => {
    const exercise = bySlug.get(activity.slug);
    return exercise ? [{ activity, exercise }] : [];
  });
}
/** As old as possible, so the server's version always counts as newer. */
const fromApp = (e: (typeof ACTIVITY_EXERCISES)[number]): Exercise => ({ ...e, updatedAt: new Date(0).toISOString(), deletedAt: null });

/** Starts the clock on a new workout; does nothing while another workout is in progress. */
export async function startActivity(db: LiftlogDB, userId: string, exerciseId: string, at = Date.now()): Promise<void> {
  if (await getActiveWorkout(db, userId)) return;
  const now = new Date(at).toISOString();
  const ctx = { userId, now, newId: () => crypto.randomUUID() };
  const workout = newWorkoutRow(ctx, { startedAt: now });
  const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId, position: 0 });
  const bundled = ACTIVITY_EXERCISES.find((e) => e.id === exerciseId);
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.exercises, db.meta], async () => {
    if (bundled && !(await db.exercises.get(exerciseId))) await db.exercises.add(fromApp(bundled));
    await clock.set({ workoutId: workout.id, runningSince: at, beforeMs: 0 }, db);
    await db.workoutExercises.add(we);
    await db.workoutSets.add(newSetRow(ctx, we.id, 0, {}));
    await db.workouts.add(workout);
  });
}

export interface LoggedActivity {
  activity: Activity;
  set: WorkoutSet;
}

export async function workoutActivity(db: LiftlogDB, workoutId: string): Promise<LoggedActivity | null> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) return null;
  const wes = await listWorkoutExercises(db, workoutId);
  return activityOf(workout, await Promise.all(wes.map(async (we) => ({ exercise: await db.exercises.get(we.exerciseId), sets: await listSets(db, we.id) }))));
}

export interface ActivityResult {
  distanceM: number | null;
  durationSeconds: number;
  notes: string | null;
}

/**
 * Write the result. The workout lasts as long as the time says, so pauses don't count as training.
 * A time typed in that is longer than the clock has been running (started late) moves the start
 * back, so nothing ends in the future.
 */
export async function saveActivity(db: LiftlogDB, workout: Workout, logged: LoggedActivity, r: ActivityResult, at = Date.now()): Promise<void> {
  const now = new Date(at).toISOString();
  const start = Math.min(Date.parse(workout.startedAt), at - r.durationSeconds * 1000);
  const startedAt = new Date(start).toISOString();
  const finishedAt = new Date(start + r.durationSeconds * 1000).toISOString();
  await db.transaction("rw", db.workouts, db.workoutSets, async () => {
    await db.workoutSets.update(logged.set.id, { distanceM: r.distanceM, durationSeconds: r.durationSeconds, completedAt: finishedAt, updatedAt: now });
    await db.workouts.update(workout.id, { startedAt, finishedAt, notes: r.notes, updatedAt: now });
  });
}

/** Last time's result for an activity. */
export async function lastResult(db: LiftlogDB, userId: string, exerciseId: string): Promise<WorkoutSet | null> {
  return (await getPreviousSets(db, userId, exerciseId)).find(isWorkingSet) ?? null;
}

/** Swims are measured in metres, everything else in kilometres. */
export const inMetres = (activity: Pick<Activity, "rate">) => activity.rate === "per100";
export const formatDistance = (activity: Pick<Activity, "rate">, m: number) => (inMetres(activity) ? `${Math.round(m).toLocaleString()} m` : formatKm(m));
export const rateLabel = (activity: Pick<Activity, "rate">) => (activity.rate === "speed" ? "Average speed" : "Pace");

/** How a pool swim's distance was last typed in: metres, or lengths of a pool. */
const poolSchema = z.object({ by: z.enum(["metres", "lengths"]), poolM: z.number().positive() });
export type PoolEntry = z.infer<typeof poolSchema>;
export const poolEntry = localSetting<PoolEntry>("activity.pool", { by: "metres", poolM: 25 }, json(poolSchema));

export const formatKm = (m: number) => `${formatKg(Math.round(m / 10) / 100)} km`;

/** "5:23 /km" for running and walking, "18.4 km/h" for riding, "2:05 /100 m" for swimming; null without a distance or time. */
export function formatRate(activity: Pick<Activity, "rate">, distanceM: number | null, seconds: number | null): string | null {
  if (!distanceM || !seconds) return null;
  if (activity.rate === "speed") return `${(distanceM / 1000 / (seconds / 3600)).toFixed(1)} km/h`;
  const [per, unit] = inMetres(activity) ? [100, "/100 m"] : [1000, "/km"];
  const pace = Math.round(seconds / (distanceM / per));
  return `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, "0")} ${unit}`;
}
