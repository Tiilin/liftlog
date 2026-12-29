import { z } from "zod";

export const SPORTS = ["strength", "crossfit", "calisthenics", "yoga", "running", "cycling", "swimming", "skiing"] as const;
export type Sport = (typeof SPORTS)[number];
export const FOCUSES = ["general", "stronger", "muscle", "powerlifting", "olympic"] as const;
export type Focus = (typeof FOCUSES)[number];
export const AIMS = ["start", "further", "faster"] as const;
export type Aim = (typeof AIMS)[number];
export const YOGA_AIMS = ["mobility", "strength", "calm"] as const;
export type YogaAim = (typeof YOGA_AIMS)[number];
export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];

const month = z.number().int().min(0).max(11);

/** What the user trains and how (issue #216): the answers that the week is made from. */
export const trainingProfileSchema = z.object({
  /** The main one first. */
  sports: z.array(z.enum(SPORTS)).min(1).max(20),
  focus: z.enum(FOCUSES).nullable(),
  aim: z.enum(AIMS).nullable(),
  yogaAim: z.enum(YOGA_AIMS).nullable(),
  levels: z.partialRecord(z.enum(SPORTS), z.enum(LEVELS)),
  /** The first and last month on snow (0–11), for skiers. Null: the usual one. */
  season: z.object({ from: month, to: month }).nullable(),
  days: z.number().int().min(2).max(6),
  /** The user's own routine for a session of the week, by the session's key. */
  routines: z.record(z.string().max(200), z.uuid()),
  /** Where they train: a place's id, or "none" for no equipment. Left out: the first place. */
  placeId: z.string().max(64).optional(),
  /** Sessions done somewhere else: a session's key to a place. */
  elsewhere: z.record(z.string().max(200), z.string().max(64)).optional(),
  /** Exercises swapped by hand: a session's key, place and row to a slug. */
  swaps: z.record(z.string().max(300), z.string().max(200)).optional(),
});
export type TrainingProfile = z.infer<typeof trainingProfileSchema>;

/** Synced like workouts, never shown to friends. If two devices each create a row, the newest one wins. */
export const trainingProfileRowSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  profile: trainingProfileSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type TrainingProfileRow = z.infer<typeof trainingProfileRowSchema>;
