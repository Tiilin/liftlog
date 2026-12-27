import { z } from "zod";

export const PLACE_KINDS = ["gym", "home"] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export const GEAR = ["barbell", "rack", "bench", "dumbbells", "kettlebells", "bands", "pullupBar", "dipBars", "cables", "machines"] as const;
export type Gear = (typeof GEAR)[number];

const weights = z.array(z.number().positive().max(1000)).max(200);

/** Somewhere the user trains (issue #171), what is there and in which weights. Synced like workouts, never shown to friends. */
export const placeSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  name: z.string().min(1).max(60),
  kind: z.enum(PLACE_KINDS),
  gear: z.array(z.enum(GEAR)).max(50),
  /** The weights there are, lightest first. Null: a full rack. */
  dumbbells: weights.nullable(),
  kettlebells: weights.nullable(),
  barKg: z.number().nonnegative().max(1000),
  platesKg: weights,
  /** The most the plates add up to on the bar, bar included. Null: more than you need. */
  maxBarKg: z.number().positive().max(2000).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type PlaceRow = z.infer<typeof placeSchema>;
