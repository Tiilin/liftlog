import { z } from "zod";
import { routineExerciseSchema, routineExerciseTargetSchema, routineSchema } from "./routine";
import { bodyWeightSchema } from "./body-weight";
import { exercisePrefSchema, exerciseSchema, ownExerciseSchema } from "./exercise";
import { exerciseGoalSchema } from "./exercise-goal";
import { placeSchema } from "./place";
import { routineShareSchema } from "./routine-share";
import { trainingProfileRowSchema } from "./training-profile";
import { ownWodSchema } from "./wod";
import { workoutExerciseSchema, workoutSchema, workoutSetSchema } from "./workout";

/**
 * Synced tables, in foreign-key order (parents first). Push applies them in this
 * order; pull returns them grouped the same way.
 */
export const SYNC_TABLES = [
  "routines",
  "routineExercises",
  "routineExerciseTargets",
  "workouts",
  "workoutExercises",
  "workoutSets",
  "exercisePrefs",
  "bodyWeights",
  "exerciseGoals",
  "places",
  "wods",
  "trainingProfiles",
] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

export const syncRowSchemas = {
  routines: routineSchema,
  routineExercises: routineExerciseSchema,
  routineExerciseTargets: routineExerciseTargetSchema,
  workouts: workoutSchema,
  workoutExercises: workoutExerciseSchema,
  workoutSets: workoutSetSchema,
  exercisePrefs: exercisePrefSchema,
  bodyWeights: bodyWeightSchema,
  exerciseGoals: exerciseGoalSchema,
  places: placeSchema,
  wods: ownWodSchema,
  trainingProfiles: trainingProfileRowSchema,
} as const;

const changesShape = Object.fromEntries(
  SYNC_TABLES.map((t) => [t, z.array(syncRowSchemas[t]).max(2000).default([])]),
) as { [K in SyncTable]: z.ZodDefault<z.ZodArray<(typeof syncRowSchemas)[K]>> };

export const syncChangesSchema = z.object(changesShape);
export type SyncChanges = z.infer<typeof syncChangesSchema>;

/**
 * The user's own exercises sync beside the tables: they live with the library, have an owner
 * instead of a `userId`, and the server fills in part of the row. In the push answer's `tables`.
 */
export const OWN_EXERCISES = "ownExercises";

export const syncPushRequestSchema = z.object({
  changes: syncChangesSchema,
  /** Applied before `changes`, whose rows may use them. */
  ownExercises: z.array(ownExerciseSchema).max(2000).default([]),
  /** More of the same push follows, so a workout in it may still miss its sets. */
  more: z.boolean().optional(),
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const syncPushResponseSchema = z.object({
  /** Rows written (inserted or newer than the server copy). */
  applied: z.number().int(),
  /** Rows ignored because the server already had a newer version. */
  skipped: z.number().int(),
  /**
   * Tables this server knows. Missing from an older API, which silently drops tables it
   * doesn't know; the client then keeps those rows dirty and pushes them again later.
   */
  tables: z.array(z.string()).optional(),
});
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>;

export const syncPullResponseSchema = z.object({
  changes: syncChangesSchema,
  /** Opaque server cursor to pass as `since` next time. */
  cursor: z.iso.datetime(),
  /** True when a table hit the page limit; pull again with the new cursor. */
  more: z.boolean(),
  /**
   * Routine shares the user owns or receives, changed since the cursor (issue #81). Rows of
   * routines shared with the user arrive in `changes` with the owner's `userId`; when a share
   * the user receives has ended, the app drops that routine's rows. Missing from older APIs.
   */
  shares: z.array(routineShareSchema).optional(),
  /** The user's own exercises, deleted ones too: history needs their names. Missing from older APIs. */
  ownExercises: z.array(exerciseSchema).optional(),
  /**
   * Other users' custom exercises the user needs: used in a routine shared with them, or in
   * their own workouts. Missing from older APIs.
   */
  sharedExercises: z.array(exerciseSchema).optional(),
});
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;

export const SYNC_PAGE_SIZE = 1000;

/** Tables every deployed API has synced since before `tables` was added to the push response. */
export const LEGACY_SYNC_TABLES: readonly SyncTable[] = SYNC_TABLES.filter((t) => t !== "bodyWeights");
