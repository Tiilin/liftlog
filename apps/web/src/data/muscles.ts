import { isMuscleGroup, isWorkingSet, MUSCLE_GROUPS, type Exercise, type MuscleGroup, type SetLike } from "@liftlog/shared";

export interface TrainedMuscles {
  primary: MuscleGroup[];
  /** Only muscles that weren't a primary muscle of another exercise. */
  secondary: MuscleGroup[];
}

/** Muscles worked by the exercises with at least one working set, head to toe. */
export function trainedMuscles(
  entries: readonly { exercise: Pick<Exercise, "primaryMuscles" | "secondaryMuscles"> | undefined; sets: readonly SetLike[] }[],
): TrainedMuscles {
  const primary = new Set<MuscleGroup>();
  const secondary = new Set<MuscleGroup>();
  for (const { exercise, sets } of entries) {
    if (!exercise || !sets.some(isWorkingSet)) continue;
    for (const m of exercise.primaryMuscles) if (isMuscleGroup(m)) primary.add(m);
    for (const m of exercise.secondaryMuscles) if (isMuscleGroup(m)) secondary.add(m);
  }
  return {
    primary: MUSCLE_GROUPS.filter((m) => primary.has(m)),
    secondary: MUSCLE_GROUPS.filter((m) => secondary.has(m) && !primary.has(m)),
  };
}
