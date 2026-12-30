import { bodyPartSets, countsForMuscles, formatWodResult, isWorkingSet, setVolume, type BodyPart, type BodyPartSets, type Exercise, type LoggedWod, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import { activityOf, formatDistance, type Activity } from "./activities";
import type { LiftlogDB } from "./db";
import { exerciseGoals, reachesGoal } from "./goals";
import { loadFinishedHistory } from "./history";
import { bestsFrom, exerciseRecord, raiseBests, type Bests, type ExerciseRecord } from "./records";
import { beatsPrevious } from "./rewards";
import { effectiveTracking, trackingOverrides } from "./tracking";
import { partOf } from "./workouts";

/** Aggregates for the profile page, all derived from finished local workouts. */

export interface WorkoutFacts {
  workout: Workout;
  durationMin: number;
  volumeKg: number;
  reps: number;
  /** Working (non warm-up) sets per primary muscle. */
  muscleSets: Record<string, number>;
  /** Working sets per exercise block, for the ones with a known exercise. */
  exerciseSets: { exercise: Exercise; sets: number }[];
  /** Every exercise with a working set, whatever its tracking type (same rule as My exercises). */
  exerciseIds: string[];
  /** Heaviest completed working set per exercise (kg, at least one rep). */
  bestKgByExercise: Record<string, number>;
  /** Reps done at that heaviest weight (the most, if several sets tie). */
  bestRepsByExercise: Record<string, number>;
  /** Set when the workout is a run, ride, walk or swim of its own. */
  activity?: { label: Activity["label"] | (string & {}); distance: string | null } | null;
  /** The same activity with what was logged; null for everything else, WODs too. */
  logged?: { activity: Activity; set: WorkoutSet } | null;
  /** Personal records set in this workout, at most one per exercise. */
  records: ExerciseRecord[];
  /** Exercises where a goal weight was reached: the goal now, or an earlier one that has been changed or removed. */
  goalsReached?: string[];
  /** Sets that beat the matching one the time before (`beatsPrevious()`), records included. */
  beaten?: number;
}

/** Newest first. Records come from replaying the workouts in order, by each exercise's "Log as" type. */
/** A WOD by its name and result. In a session it is the session, with the WOD beside it. */
const wodLabel = (workout: Workout, wod: LoggedWod, result: string) => (workout.session ? { label: workout.session.name, distance: `${wod.name} ${result}` } : { label: wod.name, distance: result });

export async function workoutFacts(db: LiftlogDB, userId: string): Promise<WorkoutFacts[]> {
  // Before the history: Dexie doesn't track reads made after its native `Promise.all`.
  const goals = await exerciseGoals(db, userId);
  const reachedBefore = (await db.exerciseGoals.where("userId").equals(userId).toArray()).filter((g) => g.reachedAt);
  const { workouts, workoutExercises, setsByWorkoutExercise, exercises } = await loadFinishedHistory(db, userId);
  const byWorkout = new Map<string, WorkoutExercise[]>(workouts.map((w) => [w.id, []]));
  for (const we of workoutExercises) byWorkout.get(we.workoutId)!.push(we);

  const overrides = await trackingOverrides(db, userId);
  const bests = new Map<string, Bests>();

  const lastSets = new Map<string, WorkoutSet[]>();
  const out: WorkoutFacts[] = [];
  for (const workout of workouts) {
    let volumeKg = 0;
    let reps = 0;
    const muscleSets: Record<string, number> = {};
    const exerciseSets: WorkoutFacts["exerciseSets"] = [];
    const bestKgByExercise: Record<string, number> = {};
    const bestRepsByExercise: Record<string, number> = {};
    // An exercise can appear twice in one workout; its sets count together.
    const setsByExercise = new Map<string, WorkoutSet[]>();
    for (const we of byWorkout.get(workout.id)!) {
      const ex = exercises.get(we.exerciseId);
      const sets = setsByWorkoutExercise.get(we.id)!.filter(isWorkingSet);
      if (ex && sets.length) exerciseSets.push({ exercise: ex, sets: sets.length });
      setsByExercise.set(we.exerciseId, [...(setsByExercise.get(we.exerciseId) ?? []), ...sets]);
      for (const s of sets) {
        volumeKg += setVolume(s) ?? 0;
        if (s.weightKg != null && s.weightKg > 0 && (s.reps ?? 0) >= 1) {
          const prev = bestKgByExercise[we.exerciseId] ?? 0;
          if (s.weightKg > prev) bestRepsByExercise[we.exerciseId] = s.reps!;
          else if (s.weightKg === prev) bestRepsByExercise[we.exerciseId] = Math.max(bestRepsByExercise[we.exerciseId] ?? 0, s.reps!);
          bestKgByExercise[we.exerciseId] = Math.max(prev, s.weightKg);
        }
        reps += s.reps ?? 0;
        for (const m of ex && countsForMuscles(ex) ? ex.primaryMuscles : []) muscleSets[m] = (muscleSets[m] ?? 0) + 1;
      }
    }
    const exerciseIds = [...setsByExercise].filter(([, sets]) => sets.length > 0).map(([id]) => id);
    const records: ExerciseRecord[] = [];
    let beaten = 0;
    for (const [id, sets] of setsByExercise) {
      const tracking = effectiveTracking(exercises.get(id), overrides);
      const before = bests.get(id) ?? {};
      const record = exerciseRecord(id, sets, tracking, before);
      if (record) records.push(record);
      // Compared as during the workout: same routine and variant, or the last time anywhere. Working sets in order.
      const part = workout.session && partOf(workout, byWorkout.get(workout.id)!.find((we) => we.exerciseId === id)!);
      const { routineId, variant } = part?.routineId ? part : workout;
      const apart = !!(part?.circuit ?? part?.yoga);
      const from = apart ? `circuit/${id}` : routineId ? `${routineId}/${variant ?? "heavy"}/${id}` : id;
      beaten += sets.filter((s, i) => beatsPrevious(s, lastSets.get(from)?.[i], tracking) !== null).length;
      if (sets.length) for (const key of new Set(apart ? [from] : [from, id])) lastSets.set(key, sets);
      bests.set(id, raiseBests(before, bestsFrom([{ sets }], tracking)));
    }
    const blocks = byWorkout.get(workout.id)!.map((we) => ({ exercise: exercises.get(we.exerciseId), sets: setsByWorkoutExercise.get(we.id)! }));
    const activity = activityOf(workout, blocks);
    const durationMin = Math.max(0, (Date.parse(workout.finishedAt!) - Date.parse(workout.startedAt)) / 60000);
    const goalsReached = [
      ...Object.entries(bestKgByExercise).flatMap(([id, kg]) => (goals.has(id) && reachesGoal(goals.get(id)!, kg, workout.startedAt) ? [id] : [])),
      ...reachedBefore.flatMap((g) => (workout.finishedAt! >= g.reachedAt! ? [g.exerciseId] : [])),
    ];
    out.push({ workout, durationMin, volumeKg, reps, muscleSets, exerciseSets, exerciseIds, bestKgByExercise, bestRepsByExercise, activity: workout.wod?.result ? wodLabel(workout, workout.wod, formatWodResult(workout.wod, workout.wod.result)) : activity && { label: activity.activity.label, distance: activity.set.distanceM ? formatDistance(activity.activity, activity.set.distanceM) : null }, logged: activity, records, beaten, goalsReached });
  }
  return out.reverse();
}

/** Monday 00:00 local time of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export interface WeekBucket {
  start: Date;
  workouts: number;
  durationMin: number;
  volumeKg: number;
  reps: number;
  distanceM: number;
}

/** The last `weeks` weeks (oldest first), including empty ones. Distance counts the activities in `slugs`. */
export function weeklyBuckets(facts: WorkoutFacts[], now: Date, weeks = 12, slugs: readonly string[] = []): WeekBucket[] {
  const current = weekStart(now);
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(current);
    start.setDate(start.getDate() - 7 * (weeks - 1 - i));
    return { start, workouts: 0, durationMin: 0, volumeKg: 0, reps: 0, distanceM: 0 };
  });
  for (const f of facts) {
    const ws = weekStart(new Date(f.workout.startedAt)).getTime();
    const b = buckets.find((x) => x.start.getTime() === ws);
    if (!b) continue;
    b.workouts += 1;
    b.durationMin += f.durationMin;
    b.volumeKg += f.volumeKg;
    b.reps += f.reps;
    if (f.logged && slugs.includes(f.logged.activity.slug)) b.distanceM += f.logged.set.distanceM ?? 0;
  }
  return buckets;
}

/** Workouts per week, keyed by the week's Monday (local, ms). */
export function workoutsPerWeek(facts: WorkoutFacts[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const f of facts) {
    const k = weekStart(new Date(f.workout.startedAt)).getTime();
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/**
 * Consecutive weeks that met the weekly goal, counting back from this week.
 * This week only counts once its goal is met, and never breaks the streak while it's still running.
 */
export function weekStreak(facts: WorkoutFacts[], now: Date, goal = 1): number {
  const perWeek = workoutsPerWeek(facts);
  const met = (d: Date) => (perWeek.get(d.getTime()) ?? 0) >= goal;
  const cursor = weekStart(now);
  if (!met(cursor)) cursor.setDate(cursor.getDate() - 7);
  let streak = 0;
  while (met(cursor)) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

export interface BodyPartStats {
  current: Record<BodyPart, BodyPartSets>;
  /** The period of the same length just before; null when the history doesn't reach back to its start. */
  previous: Record<BodyPart, BodyPartSets> | null;
}

/** Working sets per body part over the last `days` days, next to the days before them. */
export function bodyPartStats(facts: WorkoutFacts[], now: number, days: number): BodyPartStats {
  const between = (from: number, to: number) =>
    bodyPartSets(
      facts
        .filter((f) => Date.parse(f.workout.startedAt) >= from && Date.parse(f.workout.startedAt) < to)
        .flatMap((f) => f.exerciseSets.map(({ exercise, sets }) => ({ ...exercise, sets }))),
    );
  const since = now - days * 86400000;
  const before = since - days * 86400000;
  const covered = facts.some((f) => Date.parse(f.workout.startedAt) <= before);
  return { current: between(since, Infinity), previous: covered ? between(before, since) : null };
}

/** yyyy-mm-dd (local) → workouts that day. */
export function workoutsByDay(facts: readonly WorkoutFacts[]): Map<string, WorkoutFacts[]> {
  const map = new Map<string, WorkoutFacts[]>();
  for (const f of facts) {
    const key = localDayKey(new Date(f.workout.startedAt));
    map.set(key, [...(map.get(key) ?? []), f]);
  }
  return map;
}

export const localDayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
