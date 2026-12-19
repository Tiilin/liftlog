import { z } from "zod";

/** Accepted body weight range in kg (issue #4). Wide enough for anyone, narrow enough to catch typos like 8 or 800. */
export const BODY_WEIGHT_MIN_KG = 20;
export const BODY_WEIGHT_MAX_KG = 400;

/** One weigh-in. Synced like workouts (SPEC: sync design). */
export const bodyWeightSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  measuredAt: z.iso.datetime(),
  weightKg: z.number().min(BODY_WEIGHT_MIN_KG).max(BODY_WEIGHT_MAX_KG),
  notes: z.string().max(500).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type BodyWeight = z.infer<typeof bodyWeightSchema>;
