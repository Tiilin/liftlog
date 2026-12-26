import { z } from "zod";
import { avatarHashSchema } from "./avatar";
import { partnerInviteSchema, partnerSchema } from "./partner";
import { routineShareSchema } from "./routine-share";

/** Local calendar date, e.g. "2026-12-14". */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** How far back the feed on the Friends page goes. */
export const FEED_DAYS = 14;

/** A workout as friends see it: what was trained and for how long, never weights, reps or the time of day. */
const sharedWorkoutSchema = z.object({
  id: z.uuid(),
  day,
  label: z.string().max(80),
  minutes: z.number().int().nonnegative(),
  exercises: z.array(z.object({ exerciseId: z.uuid(), name: z.string().max(80) })).max(40),
});

/**
 * What a user shares with friends. Computed on the owner's phone (same numbers as their
 * own profile) and published after sync; friends never read the underlying workouts.
 */
export const profileSummarySchema = z.object({
  /** Monday of the week the numbers below are for, in the owner's local time. */
  weekStart: day,
  weeklyGoal: z.number().int().min(1).max(7),
  thisWeek: z.number().int().nonnegative(),
  /** Weeks in a row that met the goal, as of `weekStart` (this week counts once it's met). */
  streak: z.number().int().nonnegative(),
  workoutsThisMonth: z.number().int().nonnegative(),
  totalWorkouts: z.number().int().nonnegative(),
  lastWorkout: z
    .object({
      id: z.uuid(),
      day,
      /** Routine name, or the main muscle groups. Never weights or times. */
      label: z.string().max(80),
    })
    .nullable(),
  /** The last `FEED_DAYS` days, newest first, for the feed. Optional: older apps don't publish it. */
  recentWorkouts: z.array(sharedWorkoutSchema).max(30).optional(),
  achievements: z.object({
    unlocked: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    /**
     * `icon` is legacy: older apps sent an emoji. Current apps leave it out and every app shows the
     * art for the achievement `id` (unknown ids get a fallback badge).
     */
    recent: z.array(z.object({ id: z.string(), icon: z.string().max(8).optional(), title: z.string().max(40), day })).max(8),
  }),
  /** Heaviest set on the user's most-trained lifts; only present when they share personal records. */
  records: z
    .array(z.object({ exerciseId: z.uuid(), name: z.string().max(80), weightKg: z.number().nonnegative(), reps: z.number().int().positive(), day, /** Beat an earlier one, so it's news and not just the first time. */ improved: z.boolean().optional() }))
    .max(5)
    .optional(),
  /**
   * This week's totals, for the owner's own Friday summary notification. Never shown to friends
   * (the friends list strips it). Optional: older apps don't publish it.
   */
  week: z
    .object({
      volumeKg: z.number().nonnegative(),
      minutes: z.number().int().nonnegative(),
      /** Personal records, at most one per exercise and workout (the app's `data/records.ts`). */
      prs: z.number().int().nonnegative(),
    })
    .optional(),
});
export type ProfileSummary = z.infer<typeof profileSummarySchema>;

export const profileSettingsSchema = z.object({
  weeklyGoal: z.number().int().min(1).max(7),
  shareProfile: z.boolean(),
  shareRecords: z.boolean(),
});
export type ProfileSettings = z.infer<typeof profileSettingsSchema>;

export const HIGH_FIVE_KINDS = ["streak", "workout"] as const;
export type HighFiveKind = (typeof HIGH_FIVE_KINDS)[number];

/**
 * What a cheer can say. Ready-made, so every one is kind; the receiver's app shows the text for the id.
 * Never about a missed goal or how far behind someone is.
 */
export const CHEERS = {
  "got-this": "You've got this!",
  "rooting": "I'm rooting for you",
  "one-at-a-time": "One workout at a time",
  "together": "Want to train together?",
} as const;
export type CheerId = keyof typeof CHEERS;
export const CHEER_IDS = Object.keys(CHEERS) as [CheerId, ...CheerId[]];

export const friendSchema = z.object({
  userId: z.string(),
  name: z.string(),
  /** Null when they've turned sharing off or haven't opened the app since this existed. */
  summary: profileSummarySchema.nullable(),
  updatedAt: z.iso.datetime().nullable(),
  /** High-fives you've already given them, so the buttons can show "sent". */
  givenHighFives: z.array(z.object({ kind: z.enum(HIGH_FIVE_KINDS), ref: z.string() })),
  /** Monday of the week the user last cheered them on: once a week is enough. Optional for lists cached before it existed. */
  cheeredWeek: day.nullable().optional(),
  /** Profile picture version, see `avatarUrl()`. Null = initials. Optional for lists cached before it existed. */
  avatarHash: avatarHashSchema.nullable().optional(),
  /** Workouts the user and this friend did together. Optional for lists cached before it existed. */
  workoutsTogether: z.number().int().nonnegative().optional(),
  /** Who the friend's last workout was with: a name, or "you". Only once both have it in their history. */
  lastWorkoutWith: z.string().optional(),
});
export type Friend = z.infer<typeof friendSchema>;

export const friendRequestSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  createdAt: z.iso.datetime(),
});
export type FriendRequest = z.infer<typeof friendRequestSchema>;

export const receivedHighFiveSchema = z.object({
  id: z.uuid(),
  fromName: z.string(),
  kind: z.enum(HIGH_FIVE_KINDS),
  createdAt: z.iso.datetime(),
});
export type ReceivedHighFive = z.infer<typeof receivedHighFiveSchema>;

/** Kept apart from high-fives, whose list older apps read with a fixed set of kinds. */
export const receivedCheerSchema = z.object({
  id: z.uuid(),
  fromName: z.string(),
  cheer: z.enum(CHEER_IDS),
  createdAt: z.iso.datetime(),
});
export type ReceivedCheer = z.infer<typeof receivedCheerSchema>;

/**
 * One thing a friend did, for the feed on the Friends page. Workouts carry what was trained and for
 * how long, never weights or reps. Records only from friends who share theirs.
 */
export const feedItemSchema = z.discriminatedUnion("kind", [
  sharedWorkoutSchema.extend({
    kind: z.literal("workout"),
    userId: z.string(),
    /** Who they trained with: a name, or "you". */
    trainedWith: z.string().optional(),
  }),
  z.object({ kind: z.literal("achievement"), id: z.string(), userId: z.string(), day, achievementId: z.string(), title: z.string().max(40) }),
  z.object({ kind: z.literal("record"), id: z.string(), userId: z.string(), day, exerciseId: z.uuid(), name: z.string().max(80), weightKg: z.number().nonnegative(), reps: z.number().int().positive() }),
]);
export type FeedItem = z.infer<typeof feedItemSchema>;

export const friendsResponseSchema = z.object({
  friends: z.array(friendSchema),
  incoming: z.array(friendRequestSchema),
  outgoing: z.array(friendRequestSchema),
  /** Not yet seen; marked seen with POST /api/friends/high-fives/seen. */
  highFives: z.array(receivedHighFiveSchema),
  /** Not yet seen, like `highFives` and marked seen with them. Optional for cached lists. */
  cheers: z.array(receivedCheerSchema).optional(),
  /** Routines friends want to share with you, waiting for Accept or Decline (issue #81). Optional for cached lists. */
  routineInvites: z.array(routineShareSchema).optional(),
  /** Workouts friends tagged the user on, waiting for an answer (issue #116). Optional for cached lists. */
  workoutInvites: z.array(partnerInviteSchema).optional(),
  /** What friends did in the last two weeks, newest first. Optional for cached lists. */
  feed: z.array(feedItemSchema).optional(),
});
export type FriendsResponse = z.infer<typeof friendsResponseSchema>;

export const friendsBadgeResponseSchema = z.object({
  incoming: z.number().int(),
  highFives: z.number().int(),
  cheers: z.number().int().optional(),
  routineInvites: z.number().int().optional(),
  workoutInvites: z.number().int().optional(),
  /** Who the user can tag on a workout; sent here so the app knows without loading the friends list. */
  partners: z.array(partnerSchema).optional(),
});

export const addFriendRequestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });
export const highFiveRequestSchema = z.object({ kind: z.enum(HIGH_FIVE_KINDS), ref: z.string().min(1).max(64) });

export const cheerRequestSchema = z.object({ cheer: z.enum(CHEER_IDS), week: day });

/** Workouts left to the friend's weekly goal, as of the viewer's current week. */
export const workoutsLeft = (s: ProfileSummary, currentWeekStart: string): number => Math.max(0, s.weeklyGoal - summaryAsOf(s, currentWeekStart).thisWeek);

/**
 * Whether to suggest cheering a friend on: the goal is still within reach, and it's Thursday or
 * later, or every day left is needed. `weekday` is 1 = Monday … 7 = Sunday.
 */
export function couldUseACheer(s: ProfileSummary, currentWeekStart: string, weekday: number): boolean {
  const left = workoutsLeft(s, currentWeekStart);
  const daysLeft = 8 - weekday;
  return left > 0 && left <= daysLeft && (weekday >= 4 || left === daysLeft);
}

/**
 * A summary published some weeks ago shouldn't keep bragging: roll it forward to the viewer's
 * current week. `currentWeekStart` is the viewer's Monday as "YYYY-MM-DD".
 */
export function summaryAsOf(s: ProfileSummary, currentWeekStart: string): { thisWeek: number; streak: number } {
  if (s.weekStart === currentWeekStart) return { thisWeek: s.thisWeek, streak: s.streak };
  const weeksBehind = Math.round((Date.parse(currentWeekStart) - Date.parse(s.weekStart)) / (7 * 86400000));
  // Last published week still counts if its goal was met; anything older has lapsed.
  if (weeksBehind === 1) return { thisWeek: 0, streak: s.thisWeek >= s.weeklyGoal ? s.streak : 0 };
  return { thisWeek: 0, streak: 0 };
}
