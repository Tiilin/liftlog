import { z } from "zod";
import { SET_TYPES, VARIANTS } from "./enums";

const syncFields = {
  userId: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
};

export const workoutSchema = z.object({
  id: z.uuid(),
  routineId: z.uuid().nullable(),
  variant: z.enum(VARIANTS).nullable(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  notes: z.string().nullable(),
  /** Training partner tagged on this workout, and their name then (issue #82). Missing from older apps. */
  partnerUserId: z.string().nullish(),
  partnerName: z.string().nullish(),
  /** The user logs the partner's sets on this phone too (issue #111). Missing from older apps. */
  logForPartner: z.boolean().nullish(),
  ...syncFields,
});
export type Workout = z.infer<typeof workoutSchema>;

export const workoutExerciseSchema = z.object({
  id: z.uuid(),
  workoutId: z.uuid(),
  exerciseId: z.uuid(),
  position: z.number().int(),
  notes: z.string().nullable(),
  supersetGroup: z.number().int().positive().nullable().default(null),
  ...syncFields,
});
export type WorkoutExercise = z.infer<typeof workoutExerciseSchema>;

export const workoutSetSchema = z.object({
  id: z.uuid(),
  workoutExerciseId: z.uuid(),
  position: z.number().int(),
  setType: z.enum(SET_TYPES),
  weightKg: z.number().nonnegative().nullable(),
  reps: z.number().int().nonnegative().nullable(),
  durationSeconds: z.number().int().nonnegative().nullable(),
  distanceM: z.number().nonnegative().nullable(),
  rpe: z.number().min(1).max(10).nullable(),
  completedAt: z.iso.datetime().nullable(),
  /** The training partner's weight and reps on this set, when the user logs for both (issue #111). */
  partnerWeightKg: z.number().nonnegative().nullish(),
  partnerReps: z.number().int().nonnegative().nullish(),
  ...syncFields,
});
export type WorkoutSet = z.infer<typeof workoutSetSchema>;

/** Epley estimated one-rep max. Returns null when not computable. */
export function estimatedOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null || reps <= 0) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
