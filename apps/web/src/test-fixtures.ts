import type { Exercise } from "@liftlog/shared";

let n = 0;
export function makeExercise(p: Partial<Exercise> & { name: string }): Exercise {
  n += 1;
  return {
    id: `00000000-0000-5000-8000-${String(n).padStart(12, "0")}`,
    slug: p.name.replace(/\W+/g, "_"),
    primaryMuscles: [],
    secondaryMuscles: [],
    equipment: null,
    category: "strength",
    level: "beginner",
    force: null,
    mechanic: null,
    instructions: [],
    imagePaths: [],
    trackingType: "weight_reps",
    isCustom: false,
    ownerId: null,
    updatedAt: "2026-12-17T20:56:00.000Z",
    deletedAt: null,
    ...p,
  };
}
