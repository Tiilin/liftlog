import { z } from "zod";

/** How fast the weight may go up towards a goal. `keep` holds it where it is. */
export const GOAL_PACES = ["steady", "faster", "keep"] as const;
export type GoalPace = (typeof GOAL_PACES)[number];

/**
 * The user's goal for one exercise: from `startKg` on `startedAt` to `kg` at `pace` (for `keep` both
 * weights are the one to hold). Synced like workouts; if two devices create a row for the same
 * exercise, the newest one wins.
 */
export const exerciseGoalSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  exerciseId: z.uuid(),
  pace: z.enum(GOAL_PACES),
  kg: z.number().positive().max(2000),
  startKg: z.number().positive().max(2000),
  startedAt: z.iso.datetime(),
  /** When a goal weight on this exercise was first reached. Written when that goal is changed or removed, so its achievement stays (issue #211). */
  reachedAt: z.iso.datetime().nullish(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type ExerciseGoal = z.infer<typeof exerciseGoalSchema>;
