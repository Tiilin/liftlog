import { effectiveTracking, isTaggedFriend, partnerFields, partnerPrefill, setAsPartner, workoutPartners, type TargetSet, type Workout, type WorkoutSet } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { heavyFill, heavyPlanOf, suggestHeavy, type Weights } from "./heavy-plan";
import { heavyBasis, heavyListFor } from "./heavy-set";
import { lastSetsByExercise } from "./partners";
import { fillFrom, progressionOn, skipStep, workoutSteps, type NextStep } from "./progression";
import { previousForWorkout } from "./routines";
import { finishSetTimer } from "./set-timer";
import { trackingOverrides } from "./tracking";
import { listSets, listWorkoutExercises, toggleSetComplete } from "./workouts";

/** What the empty fields of each set stand for: a heavy set's plan, else today's goal, else last time. */
export function prefill({ sets, previous, goal, heavy }: { sets: WorkoutSet[]; previous: WorkoutSet[]; /** Null when it is skipped or there is none. */ goal: NextStep | null; heavy: { list: TargetSet[]; kg: number | null; weights: Weights } | null }): (WorkoutSet | undefined)[] {
  if (heavy) return heavyFill(heavy.list, sets, heavy.kg, heavy.weights);
  return goal ? fillFrom(goal, sets, previous) : previous;
}

const VALUES = ["weightKg", "reps", "durationSeconds", "distanceM"] as const;

/**
 * *Done* on a part: every set left in it is ticked with the numbers its fields show, as if each ✓ was tapped.
 * A set without any number stays as it is, since there is nothing to log.
 */
export async function completePart(db: LiftlogDB, workout: Workout, partId: string): Promise<void> {
  const steps = (await progressionOn(db)) ? await workoutSteps(db, workout) : null;
  const overrides = await trackingOverrides(db, workout.userId);
  const friends = await Promise.all(workoutPartners(workout).filter(isTaggedFriend).filter((f) => f.log).map(async (f) => ({ userId: f.userId, last: await lastSetsByExercise(db, workout, f) })));
  for (const we of await listWorkoutExercises(db, workout.id)) {
    if (we.partId !== partId) continue;
    const sets = await listSets(db, we.id);
    if (sets.every((s) => s.completedAt)) continue;
    const tracking = effectiveTracking(await db.exercises.get(we.exerciseId), overrides);
    const list = tracking === "weight_reps" ? await heavyListFor(db, we) : null;
    const plan = list && heavyPlanOf(list);
    const basis = plan && (await heavyBasis(db, we.userId, we.exerciseId, plan, workout.routineId));
    const fill = prefill({
      sets,
      previous: await previousForWorkout(db, workout, we.exerciseId, we.partId),
      goal: (await skipStep(we.id).get(db)) ? null : (steps?.get(we.exerciseId) ?? null),
      heavy: plan && basis ? { list: list!, kg: suggestHeavy(plan, basis)?.kg ?? null, weights: basis.weights } : null,
    });
    const theirs = partnerFields(tracking).length ? friends.map((f) => [f.userId, partnerPrefill(sets.map((s) => setAsPartner(s, f.userId)), f.last.get(we.exerciseId), fill.map((x) => x!))] as const) : [];
    for (const [i, s] of sets.entries()) {
      if (!VALUES.some((k) => (s[k] ?? fill[i]?.[k]) != null)) continue;
      await finishSetTimer(db, s.id);
      await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
        // Read again, so that a second tap can't untick it.
        if ((await db.workoutSets.get(s.id))?.completedAt) return;
        await toggleSetComplete(db, s, fill[i], undefined, new Map(theirs.map(([id, of]) => [id, of.get(s.id)!])));
      });
    }
  }
}
