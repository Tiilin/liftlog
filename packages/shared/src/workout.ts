import { z } from "zod";
import { SET_TYPES, VARIANTS } from "./enums";
import { workoutSessionSchema } from "./session";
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
  /** Friends tagged on this workout, with their names then. Read and write with `workoutPartners()` and `partnerColumns()`. */
  morePartners: z.array(taggedPartnerSchema).nullish(),
  /** Set when it came from the user's Garmin watch (issue #192), with what the watch knew besides distance and time. Missing from older apps. */
  garminActivityId: z.string().nullish(),
  avgHeartRate: z.number().int().positive().nullish(),
  climbM: z.number().int().nonnegative().nullish(),
  /** What was done and how it went, for a workout of the day (issue #203). Missing from older apps. */
  wod: loggedWodSchema.nullish(),
  /** The parts, for a workout made of several (issue #217). Its WOD is in `wod` and its sets are ordinary rows. */
  session: workoutSessionSchema.nullish(),
  /** Stretching done right after it (issue #284): how long, and which ones. Never counted as sets or as a workout. */
  stretch: z.object({ seconds: z.number().int().positive(), names: z.array(z.string().max(200)).max(30) }).nullish(),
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
  /** The part of the session it belongs to. */
  partId: z.uuid().nullish(),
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
  /** Tagged friends' weight and reps on this set by user id, when the user logs for them too. Read with `setAsPartner()`. */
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
