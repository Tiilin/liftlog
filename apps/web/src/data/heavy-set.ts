import type { TargetSet, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { isHeavyPlan, type Basis, type HeavyPlan } from "./heavy-plan";
import { exerciseHistory } from "./history";
import { placeOfRoutine, weightsAt } from "./places";
import { recentBests } from "./programs";
import { weightStep } from "./progression";
import { getRoutineFull, plannedSets } from "./routines";

/** Reading what heavy-plan.ts works from. */

/** The plan of an exercise in a workout when it has a heavy set: kept in its part, else in the routine it came from. */
export async function heavyListFor(db: LiftlogDB, we: WorkoutExercise): Promise<TargetSet[] | null> {
  const w = await db.workouts.get(we.workoutId);
  const part = w?.session?.parts.find((p) => p.id === we.partId);
  const kept = part?.lifts?.find((l) => l.exerciseId === we.exerciseId)?.sets;
  if (kept) return kept;
  if (!w?.routineId || w.session) return null;
  const re = (await getRoutineFull(db, w.routineId))?.exercises.find((e) => e.re.exerciseId === we.exerciseId);
  const target = re?.targets[w.variant ?? "heavy"];
  const list = target ? plannedSets(target) : [];
  return isHeavyPlan(list) ? list : null;
}

const LATELY = 90 * 86_400_000;
const hardest = (sets: WorkoutSet[]) => sets.filter((s) => s.setType !== "warmup" && s.weightKg).sort((a, b) => b.weightKg! - a.weightKg!)[0];

export async function heavyBasis(db: LiftlogDB, userId: string, exerciseId: string, plan: HeavyPlan, routineId: string | null = null): Promise<Basis> {
  const exercise = await db.exercises.get(exerciseId);
  const history = (await exerciseHistory(db, userId, exerciseId)).filter((h) => Date.parse(h.workout.startedAt) > Date.now() - LATELY);
  const best = (await recentBests(db, userId, [exerciseId])).get(exerciseId) ?? null;
  const last = history.map((h) => hardest(h.sets)).filter((s) => s?.rpe != null && s.rpe >= 7 && s.reps === plan.reps);
  const at = Math.max(best ?? 0, 60);
  return { last: last.at(-1) ?? null, best, step: weightStep(exercise, at), weights: weightsAt(await placeOfRoutine(db, userId, routineId), exercise) };
}
