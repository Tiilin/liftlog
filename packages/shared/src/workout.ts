import { z } from "zod";
import { SET_TYPES, VARIANTS } from "./enums";
import { loggedWodSchema } from "./wod";

const syncFields = {
  userId: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
};

/** A friend tagged on a workout. `userId` is null for someone who trained along but isn't the user's friend: only their name is kept. */
export const taggedPartnerSchema = z.object({ userId: z.string().nullable(), name: z.string(), log: z.boolean().optional() });

/** `placeId` of a workout whose user would rather not say where. Not null, which an older app also sends. */
export const NOWHERE = "00000000-0000-0000-0000-000000000000";

export const workoutSchema = z.object({
  id: z.uuid(),
  routineId: z.uuid().nullable(),
  variant: z.enum(VARIANTS).nullable(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  notes: z.string().nullable(),
  /** The friend tagged on this workout, and their name then (issue #82). Missing from older apps. */
  partnerUserId: z.string().nullish(),
  partnerName: z.string().nullish(),
  /** The user logs the partner's sets on this phone too (issue #111). Missing from older apps. */
  logForPartner: z.boolean().nullish(),
  /** Friends tagged besides the one above (issue #132). Read all of them with `workoutPartners()`. Missing from older apps. */
  morePartners: z.array(taggedPartnerSchema).nullish(),
  /** Set when it came from the user's Garmin watch (issue #192), with what the watch knew besides distance and time. Missing from older apps. */
  garminActivityId: z.string().nullish(),
  avgHeartRate: z.number().int().positive().nullish(),
  climbM: z.number().int().nonnegative().nullish(),
  /** What was done and how it went, for a workout of the day (issue #203). Missing from older apps. */
  wod: loggedWodSchema.nullish(),
  /** Where it was done, or `NOWHERE`. Without it the routine's place counts. Missing from older apps. */
  placeId: z.uuid().nullish(),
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
  /** The tagged friend's weight and reps on this set, when the user logs for both (issue #111). */
  partnerWeightKg: z.number().nonnegative().nullish(),
  partnerReps: z.number().int().nonnegative().nullish(),
  /** The same for the friends in `morePartners`, by user id (issue #132). Read with `setAsPartner()`. Missing from older apps. */
  morePartnerSets: z.record(z.string(), z.object({ weightKg: z.number().nonnegative().nullable(), reps: z.number().int().nonnegative().nullable() })).nullish(),
  ...syncFields,
});
export type WorkoutSet = z.infer<typeof workoutSetSchema>;

/** Epley estimated one-rep max. Returns null when not computable. */
export function estimatedOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null || reps <= 0) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
