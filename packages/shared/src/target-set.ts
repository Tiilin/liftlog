import { z } from "zod";
import { SET_TYPES } from "./enums";

/** One planned set. `repsMax` makes `reps` the low end of a rep range. */
export const targetSetSchema = z.object({
  setType: z.enum(SET_TYPES),
  reps: z.number().int().positive().nullable(),
  repsMax: z.number().int().positive().nullable(),
  weightKg: z.number().nonnegative().nullable(),
  durationSeconds: z.number().int().positive().nullable(),
  distanceM: z.number().nonnegative().nullable(),
  /** The heavy set of the day (issue #263): how many reps should be left after it. Its weight is found on the day. */
  left: z.number().int().min(0).max(5).nullish(),
  /** A warm-up or back-off set that follows the heavy set, at this share of its weight. */
  share: z.number().positive().max(1).nullish(),
});
export type TargetSet = z.infer<typeof targetSetSchema>;
