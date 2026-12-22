import { z } from "zod";
import { SET_TYPES, TRACKING_TYPES, VARIANTS } from "./enums";

/**
 * Training partners (issue #82): two friends who both agreed to share sets (weight and reps) and
 * total lifted with each other. Notes, RPE, body weight and workout times are never part of it.
 */

/** Seen from the user's side: `sent` waits for the friend, `received` waits for the user. */
export const PARTNER_STATES = ["none", "sent", "received", "partners"] as const;
export type PartnerState = (typeof PARTNER_STATES)[number];

export const partnerSchema = z.object({ userId: z.string(), name: z.string() });
export type Partner = z.infer<typeof partnerSchema>;

/** Two workouts are the same session when they started at most this far apart. */
export const PARTNER_SESSION_WINDOW_MS = 3 * 3600_000;

/** At most this many exercises per request; more than any real workout has. */
export const LAST_SETS_MAX_EXERCISES = 50;

export const lastSetsQuerySchema = z.object({
  exercises: z
    .string()
    .transform((s) => [...new Set(s.split(",").filter(Boolean))])
    .pipe(z.array(z.uuid()).min(1).max(LAST_SETS_MAX_EXERCISES)),
  /** Only sessions of this variant (none counts as heavy). Left out for a workout without one. */
  variant: z.enum(VARIANTS).optional(),
});

/** A partner's working set, without RPE and times. */
export const partnerSetSchema = z.object({
  setType: z.enum(SET_TYPES),
  weightKg: z.number().nullable(),
  reps: z.number().nullable(),
  durationSeconds: z.number().nullable(),
  distanceM: z.number().nullable(),
});
export type PartnerSet = z.infer<typeof partnerSetSchema>;

/** Working sets from the partner's latest finished workout with each exercise; exercises without any are left out. */
export const lastSetsResponseSchema = z.object({
  exercises: z.array(z.object({ exerciseId: z.uuid(), tracking: z.enum(TRACKING_TYPES), sets: z.array(partnerSetSchema) })),
});
export type LastSetsResponse = z.infer<typeof lastSetsResponseSchema>;

export const partnerSessionResponseSchema = z.object({
  /** The partner's workout of the same session: their total lifted. */
  linked: partnerSchema.extend({ volumeKg: z.number().nonnegative() }).nullable(),
  /** A partner tagged the user on a workout at the same time, and this workout has no partner yet. */
  suggestion: partnerSchema.nullable(),
});
export type PartnerSessionResponse = z.infer<typeof partnerSessionResponseSchema>;
