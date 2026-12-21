import type { Exercise, Variant, Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { listSets, listWorkoutExercises } from "./workouts";

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;
const present = <T>(r: T | undefined): r is T => r !== undefined;

/** The user's finished workouts and everything in them; deleted rows and unfinished workouts left out. */
export interface FinishedHistory {
  /** Oldest first. */
  workouts: Workout[];
  /** By position within a workout. */
  workoutExercises: WorkoutExercise[];
  /** Includes sets that were never completed; each caller decides which ones count. */
  sets: WorkoutSet[];
  /** The same sets per workout exercise, by position. Empty when it has none. */
  setsByWorkoutExercise: Map<string, WorkoutSet[]>;
  exercises: Map<string, Exercise>;
}

/**
 * The one way to read training history from Dexie: a fixed number of bulk queries, however many
 * workouts there are. With `exerciseId`, only the workouts with that exercise, and only its sets.
 */
export async function loadFinishedHistory(db: LiftlogDB, userId: string, exerciseId?: string): Promise<FinishedHistory> {
  // One read transaction: a consistent snapshot, and it keeps these reads out of Dexie's live-query
  // cache, which could answer with the state from just before a workout was finished.
  const rows = await db.transaction("r", [db.workouts, db.workoutExercises, db.workoutSets, db.exercises], async () => {
    let workouts: Workout[];
    let wes: WorkoutExercise[];
    let sets: WorkoutSet[];
    if (exerciseId) {
      wes = await db.workoutExercises.where("exerciseId").equals(exerciseId).toArray();
      workouts = (await db.workouts.bulkGet([...new Set(wes.map((we) => we.workoutId))])).filter(present);
      sets = await db.workoutSets.where("workoutExerciseId").anyOf(wes.map((we) => we.id)).toArray();
    } else {
      // Whole tables: nearly every row on the device belongs to the history, and one read beats thousands of key lookups.
      workouts = await db.workouts.where("userId").equals(userId).toArray();
      wes = await db.workoutExercises.toArray();
      sets = await db.workoutSets.toArray();
    }
    const exercises = (await db.exercises.bulkGet([...new Set(wes.map((we) => we.exerciseId))])).filter(present);
    return { workouts, wes, sets, exercises };
  });

  const workouts = rows.workouts
    .filter((w) => w.userId === userId && alive(w) && w.finishedAt !== null)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const workoutIds = new Set(workouts.map((w) => w.id));
  const workoutExercises = rows.wes.filter((we) => alive(we) && workoutIds.has(we.workoutId)).sort((a, b) => a.position - b.position);
  const setsByWorkoutExercise = new Map<string, WorkoutSet[]>(workoutExercises.map((we) => [we.id, []]));
  const sets = rows.sets.filter((s) => alive(s) && setsByWorkoutExercise.has(s.workoutExerciseId)).sort((a, b) => a.position - b.position);
  for (const s of sets) setsByWorkoutExercise.get(s.workoutExerciseId)!.push(s);
  return { workouts, workoutExercises, sets, setsByWorkoutExercise, exercises: new Map(rows.exercises.map((e) => [e.id, e])) };
}

export interface ExerciseSession {
  workout: Workout;
  sets: WorkoutSet[];
}

/** Finished sessions of one exercise, oldest first. Optionally only one variant. */
export async function exerciseHistory(
  db: LiftlogDB,
  userId: string,
  exerciseId: string,
  variant?: Variant,
): Promise<ExerciseSession[]> {
  const history = await loadFinishedHistory(db, userId, exerciseId);
  // An exercise can appear twice in one workout; merge its sets per workout.
  const byWorkout = new Map<string, WorkoutSet[]>();
  for (const we of history.workoutExercises) {
    const sets = history.setsByWorkoutExercise.get(we.id)!.filter((s) => s.completedAt);
    byWorkout.set(we.workoutId, [...(byWorkout.get(we.workoutId) ?? []), ...sets]);
  }
  return history.workouts
    .filter((w) => !variant || w.variant === variant)
    .map((workout) => ({ workout, sets: byWorkout.get(workout.id) ?? [] }))
    .filter((s) => s.sets.length > 0);
}

export interface WorkoutDetail {
  workout: Workout;
  exercises: { we: WorkoutExercise; exercise: Exercise | undefined; sets: WorkoutSet[] }[];
}

export async function workoutDetail(db: LiftlogDB, workoutId: string): Promise<WorkoutDetail | null> {
  const workout = await db.workouts.get(workoutId);
  if (!workout || !alive(workout)) return null;
  const wes = await listWorkoutExercises(db, workoutId);
  const exercises = await Promise.all(
    wes.map(async (we) => ({ we, exercise: await db.exercises.get(we.exerciseId), sets: await listSets(db, we.id) })),
  );
  return { workout, exercises };
}

/** Group items by "December 2026"-style month label, newest month first. */
export function groupByMonth<T>(items: T[], date: (t: T) => string, locale?: string): { month: string; items: T[] }[] {
  const out: { month: string; items: T[] }[] = [];
  for (const item of items) {
    const month = new Date(date(item)).toLocaleDateString(locale, { month: "long", year: "numeric" });
    const last = out[out.length - 1];
    if (last && last.month === month) last.items.push(item);
    else out.push({ month, items: [item] });
  }
  return out;
}
