import { z } from "zod";

/**
 * Every kind of training grows a wood of its own in the tree. In this order from the inside of a
 * ring and out, so that heavy days end it with the dark edge a real ring has.
 */
export const WOODS = ["skiing", "light", "calisthenics", "yoga", "swimming", "cycling", "running", "crossfit", "heavy"] as const;
export type Wood = (typeof WOODS)[number];

/** A year of the tree as friends see it: how many workouts of each kind every week had, and nothing else about them. */
export const sharedTreeSchema = z.object({
  year: z.number().int(),
  /** A week each, oldest first. */
  rings: z.array(z.partialRecord(z.enum(WOODS), z.number().int().positive())).min(1).max(53),
});
export type SharedTree = z.infer<typeof sharedTreeSchema>;
