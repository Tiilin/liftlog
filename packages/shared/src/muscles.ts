/** Every muscle group the exercise library uses (free-exercise-db's own names; the yoga poses use the same). */
export const MUSCLE_GROUPS = [
  "neck", "traps", "shoulders", "chest", "biceps", "triceps", "forearms", "abdominals",
  "middle back", "lats", "lower back", "glutes", "abductors", "adductors", "quadriceps", "hamstrings", "calves",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const isMuscleGroup = (m: string): m is MuscleGroup => (MUSCLE_GROUPS as readonly string[]).includes(m);
