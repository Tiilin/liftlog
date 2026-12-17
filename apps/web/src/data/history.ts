import type { Exercise, Variant, Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { listSets, listWorkoutExercises } from "./workouts";

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;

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
  const wes = await db.workoutExercises
    .where("exerciseId")
    .equals(exerciseId)
    .filter((we) => alive(we) && we.userId === userId)
    .toArray();
  const workouts = new Map(
    (await db.workouts.bulkGet([...new Set(wes.map((w) => w.workoutId))]))
      .filter((w): w is Workout => !!w && alive(w) && w.finishedAt !== null && (!variant || w.variant === variant))
      .map((w) => [w.id, w]),
  );

  // An exercise can appear twice in one workout; merge its sets per workout.
  const byWorkout = new Map<string, WorkoutSet[]>();
  for (const we of wes) {
    if (!workouts.has(we.workoutId)) continue;
    const sets = (await listSets(db, we.id)).filter((s) => s.completedAt);
    byWorkout.set(we.workoutId, [...(byWorkout.get(we.workoutId) ?? []), ...sets]);
  }
  return [...byWorkout.entries()]
    .filter(([, sets]) => sets.length > 0)
    .map(([id, sets]) => ({ workout: workouts.get(id)!, sets }))
    .sort((a, b) => a.workout.startedAt.localeCompare(b.workout.startedAt));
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
