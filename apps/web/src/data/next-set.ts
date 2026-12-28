import { supersetPositions, type TrackingType, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { fillFrom, progressionOn, skipStep, workoutSteps } from "./progression";
import { previousForWorkout } from "./routines";
import { effectiveTracking, trackingOverrides } from "./tracking";
import { listSets, listWorkoutExercises } from "./workouts";

export interface NextSet {
  /** The exercise's name when it is another one than was just done. */
  other: string | null;
  /** "Set 3", "Warm-up". */
  label: string;
  /** What it stands at: the numbers typed in, else today's goal or last time. */
  set: WorkoutSet;
  tracking: TrackingType;
}

type Row = Pick<WorkoutExercise, "id" | "exerciseId" | "supersetGroup"> & { sets: WorkoutSet[] };

/** Where to go after a set of `exerciseId`: on with the exercise (or round its superset), then down the list, then what was skipped. */
export function nextInLine<T extends Row>(rows: readonly T[], exerciseId: string): { row: T; index: number } | null {
  const at = rows.findIndex((r) => r.exerciseId === exerciseId);
  const open = (r: T) => r.sets.findIndex((s) => !s.completedAt);
  const groups = supersetPositions(rows.map((r) => r.supersetGroup)).map((p) => p.group);
  const same = rows.filter((_, i) => i === at || (at >= 0 && groups[at] != null && groups[i] === groups[at])).filter((r) => open(r) >= 0);
  // In a superset the exercise that is furthest behind comes next.
  same.sort((a, b) => open(a) - open(b));
  const row = same[0] ?? [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0))].find((r) => open(r) >= 0);
  return row ? { row, index: open(row) } : null;
}

export async function nextSet(db: LiftlogDB, workoutId: string, exerciseId: string): Promise<NextSet | null> {
  const workout = await db.workouts.get(workoutId);
  if (!workout) return null;
  const rows = await Promise.all((await listWorkoutExercises(db, workoutId)).map(async (we) => ({ ...we, sets: await listSets(db, we.id) })));
  const next = nextInLine(rows, exerciseId);
  const exercise = next && (await db.exercises.get(next.row.exerciseId));
  if (!next || !exercise) return null;
  const { row, index } = next;
  const previous = await previousForWorkout(db, workout, row.exerciseId);
  const goal = (await progressionOn(db)) && !(await skipStep(row.id).get(db)) ? (await workoutSteps(db, workout)).get(row.exerciseId) : undefined;
  const fill = (goal ? fillFrom(goal, row.sets, previous) : previous)[index];
  const set = row.sets[index]!;
  return {
    other: row.exerciseId === exerciseId ? null : exercise.name,
    label: set.setType === "warmup" ? "Warm-up" : `Set ${row.sets.slice(0, index + 1).filter((s) => s.setType !== "warmup").length}`,
    set: { ...set, weightKg: set.weightKg ?? fill?.weightKg ?? null, reps: set.reps ?? fill?.reps ?? null, durationSeconds: set.durationSeconds ?? fill?.durationSeconds ?? null, distanceM: set.distanceM ?? fill?.distanceM ?? null },
    tracking: effectiveTracking(exercise, await trackingOverrides(db, workout.userId)),
  };
}
