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

export const GOAL_SPORTS = ["running", "cycling", "swimming", "skiing"] as const;
export type GoalSport = (typeof GOAL_SPORTS)[number];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A race or a distance to train for, on a date (issue #219). */
export const raceGoalSchema = z.object({
  id: z.uuid(),
  sport: z.enum(GOAL_SPORTS),
  distanceM: z.number().int().min(100).max(1_000_000),
  /** What the user calls it; empty for just the distance. */
  name: z.string().max(80),
  date: day,
  /** Null: getting to the finish is the goal. */
  targetSeconds: z.number().int().positive().nullable(),
  createdOn: day,
  /** The longest session of the last month when the goal was set: what the plan starts from. */
  startM: z.number().int().min(0),
  /** Set once the day has been: a time, or null for a race that was finished without one. */
  result: z.object({ seconds: z.number().int().positive().nullable() }).optional(),
});
export type RaceGoal = z.infer<typeof raceGoalSchema>;

/** One attempt at a meet, and how it felt when it went up. */
export const meetTrySchema = z.object({ kg: z.number().positive().max(700), good: z.boolean(), feel: z.enum(["easy", "right", "hard"]).optional() });
export type MeetTry = z.infer<typeof meetTrySchema>;
export const MEET_LIFTS = ["squat", "bench", "deadlift"] as const;
export type MeetLift = (typeof MEET_LIFTS)[number];

/** A powerlifting meet to train for (issue #277). */
export const meetSchema = z.object({
  id: z.uuid(),
  name: z.string().max(80),
  date: day,
  lifts: z.enum(["all", "bench"]),
  /** Lighter openers for someone who hasn't been to one before. */
  first: z.boolean(),
  createdOn: day,
  /** Openers picked by hand instead of the suggested ones. */
  openers: z.partialRecord(z.enum(MEET_LIFTS), z.number().positive().max(700)).optional(),
  tries: z.partialRecord(z.enum(MEET_LIFTS), z.array(meetTrySchema).max(3)).optional(),
  done: z.boolean().optional(),
});
export type Meet = z.infer<typeof meetSchema>;

/** Strength in blocks of weeks: from five reps down to one, then an easier week, and again. */
export const BLOCK_WEEKS = [4, 6, 8] as const;
export const blockSchema = z.object({ weeks: z.union([z.literal(4), z.literal(6), z.literal(8)]), from: day });
export type LiftBlock = z.infer<typeof blockSchema>;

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
  /** The sport that matters most in each month, January first. Left out: the first of `sports`, all year. */
  mainByMonth: z.array(z.enum(SPORTS)).length(12).optional(),
  /** The one trained for is first among those that haven't been. */
  goals: z.array(raceGoalSchema).max(50).optional(),
  meets: z.array(meetSchema).max(50).optional(),
  block: blockSchema.optional(),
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
