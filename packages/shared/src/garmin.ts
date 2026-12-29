import { z } from "zod";

// Activities from a Garmin watch, fetched by the server with the user's own Garmin key (issue #192).

export const garminActivitySchema = z.object({
  /** Garmin's own id. */
  id: z.string(),
  /** Library slug of the exercise it becomes (`Running_Outdoor`, …). */
  slug: z.string(),
  startedAt: z.iso.datetime(),
  /** Without pauses. */
  durationSeconds: z.number().int().positive(),
  distanceM: z.number().positive().nullable(),
  avgHeartRate: z.number().int().positive().nullable(),
  climbM: z.number().int().nonnegative().nullable(),
});
export type GarminActivity = z.infer<typeof garminActivitySchema>;

export const garminResponseSchema = z.object({
  /** `expired`: there is a key, but Garmin no longer accepts it. */
  status: z.enum(["off", "on", "expired"]),
  /** Add new activities without asking. */
  auto: z.boolean(),
  /** The user has chosen what to bring over once. Until then nothing is added by itself. */
  started: z.boolean(),
  /** From the last 30 days, newest first, without those already added or turned down. */
  activities: z.array(garminActivitySchema),
});
export type GarminResponse = z.infer<typeof garminResponseSchema>;

export const garminKeyRequestSchema = z.object({ key: z.string().trim().min(1).max(4096) });
export const garminAutoRequestSchema = z.object({ auto: z.boolean() });
/** The user's answer about new activities: the ones they don't want. */
export const garminAnswerRequestSchema = z.object({ skipped: z.array(z.string().max(32)).max(500) });

/**
 * Garmin's activity types and what they become here. Garmin has many more; strength, yoga and the
 * rest are left out. The first match wins.
 */
const TYPES: readonly (readonly [RegExp, string])[] = [
  [/^(trail_running|ultra_run)$/, "Trail_Running_Walking"],
  [/(^|_)(running|run)$/, "Running_Outdoor"],
  [/^(mountain_biking|downhill_biking|enduro_mtb|e_bike_mountain)$/, "Mountain_Biking"],
  [/(^|_)(cycling|biking|ride)$|^(cyclocross|bmx|e_bike_fitness)$/, "Bicycling"],
  [/(^|_)(walking|hiking)$/, "Walking_Outdoor"],
  // The API docs don't list the type names, so both match loosely.
  [/(^|_)open_water(_swimming|_swim)?$/, "Swimming_Open_Water"],
  [/(^|_)(swimming|swim)$/, "Swimming_Pool"],
  // Winter sports end in _ws. Downhill and touring skis are something else.
  [/^roller_ski(ing)?(_ws)?$/, "Roller_Skiing"],
  [/^(cross_country|cross_country_(classic|skate)|skate|classic)_skiing(_ws)?$/, "Cross_Country_Skiing"],
];
export const garminTypeSlug = (typeKey: string): string | null => TYPES.find(([type]) => type.test(typeKey))?.[1] ?? null;
