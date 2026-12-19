import { metricsFor, type Exercise, type MetricDef, type TrackingType, type Workout, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { effectiveTracking } from "./tracking";

/**
 * "My exercises" (issue #12): every exercise with at least one completed working set in a
 * finished workout, with its number of sessions, last date and current best. Derived from Dexie
 * on the phone; nothing is stored or fetched.
 */
export interface MyExercise {
  exerciseId: string;
  exercise: Exercise | undefined;
  tracking: TrackingType;
  sessions: number;
  /** startedAt of the latest workout with the exercise. */
  lastPerformed: string;
  /** The best value of the tracking type's headline metric, over all sessions. */
  best: { metric: MetricDef; value: number } | null;
}

export type MyExercisesSort = "recent" | "name" | "sessions";

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;
const working = (s: WorkoutSet) => alive(s) && s.setType !== "warmup" && s.completedAt !== null;

/** Best value over sessions: the first metric of the type that has a value (e.g. bodyweight squats logged by weight fall back to reps). */
function bestOf(tracking: TrackingType, sessions: WorkoutSet[][]): MyExercise["best"] {
  const candidates = tracking === "weight_reps" ? [...metricsFor("weight_reps").slice(0, 2), ...metricsFor("reps_only").slice(0, 1)] : metricsFor(tracking).slice(0, 1);
  for (const metric of candidates) {
    const values = sessions.map((s) => metric.compute(s)).filter((v): v is number => v != null && v > 0);
    if (values.length) return { metric, value: Math.max(...values) };
  }
  return null;
}

/** Pure aggregation, so it can be tested without IndexedDB. */
export function aggregateMyExercises(input: {
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
  exercises: Map<string, Exercise>;
  overrides: Map<string, TrackingType | null>;
}): MyExercise[] {
  const finished = new Map(input.workouts.filter((w) => alive(w) && w.finishedAt !== null).map((w) => [w.id, w]));
  const setsByWe = new Map<string, WorkoutSet[]>();
  for (const s of input.sets) {
    if (!working(s)) continue;
    setsByWe.set(s.workoutExerciseId, [...(setsByWe.get(s.workoutExerciseId) ?? []), s]);
  }
  // exerciseId → workoutId → sets (an exercise can appear twice in one workout).
  const byExercise = new Map<string, Map<string, WorkoutSet[]>>();
  for (const we of input.workoutExercises) {
    const sets = setsByWe.get(we.id);
    if (!alive(we) || !finished.has(we.workoutId) || !sets?.length) continue;
    const perWorkout = byExercise.get(we.exerciseId) ?? new Map<string, WorkoutSet[]>();
    perWorkout.set(we.workoutId, [...(perWorkout.get(we.workoutId) ?? []), ...sets]);
    byExercise.set(we.exerciseId, perWorkout);
  }
  const out: MyExercise[] = [];
  for (const [exerciseId, perWorkout] of byExercise) {
    const exercise = input.exercises.get(exerciseId);
    const tracking = effectiveTracking(exercise ?? { id: exerciseId, trackingType: "weight_reps" }, input.overrides);
    const lastPerformed = [...perWorkout.keys()].map((id) => finished.get(id)!.startedAt).sort().at(-1)!;
    out.push({ exerciseId, exercise, tracking, sessions: perWorkout.size, lastPerformed, best: bestOf(tracking, [...perWorkout.values()]) });
  }
  return sortMyExercises(out, "recent");
}

export function sortMyExercises(list: MyExercise[], sort: MyExercisesSort): MyExercise[] {
  const name = (e: MyExercise) => e.exercise?.name ?? "";
  const byName = (a: MyExercise, b: MyExercise) => name(a).localeCompare(name(b));
  const cmp: Record<MyExercisesSort, (a: MyExercise, b: MyExercise) => number> = {
    recent: (a, b) => b.lastPerformed.localeCompare(a.lastPerformed) || byName(a, b),
    name: byName,
    sessions: (a, b) => b.sessions - a.sessions || b.lastPerformed.localeCompare(a.lastPerformed),
  };
  return [...list].sort(cmp[sort]);
}

/** Case-insensitive match on any word start or substring of the name. */
export function filterMyExercises(list: MyExercise[], query: string): MyExercise[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const words = q.split(/\s+/);
  return list.filter((e) => {
    const n = (e.exercise?.name ?? "").toLowerCase();
    return words.every((w) => n.includes(w));
  });
}

export async function myExercises(db: LiftlogDB, userId: string, overrides: Map<string, TrackingType | null>): Promise<MyExercise[]> {
  const workouts = await db.workouts.where("userId").equals(userId).filter((w) => alive(w) && w.finishedAt !== null).toArray();
  const workoutExercises = await db.workoutExercises.where("workoutId").anyOf(workouts.map((w) => w.id)).toArray();
  const sets = await db.workoutSets.where("workoutExerciseId").anyOf(workoutExercises.map((we) => we.id)).toArray();
  const exerciseIds = [...new Set(workoutExercises.map((we) => we.exerciseId))];
  const exercises = new Map((await db.exercises.bulkGet(exerciseIds)).filter((e): e is Exercise => !!e).map((e) => [e.id, e]));
  return aggregateMyExercises({ workouts, workoutExercises, sets, exercises, overrides });
}
