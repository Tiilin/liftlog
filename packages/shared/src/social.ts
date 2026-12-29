import { z } from "zod";
import { avatarHashSchema } from "./avatar";
import { PLACE_KINDS } from "./place";
import { partnerInviteSchema, partnerSchema } from "./partner";
import { routineShareSchema } from "./routine-share";
import { sharedTreeSchema } from "./tree";

/** Local calendar date, e.g. "2026-12-14". */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** How far back the feed on the Friends page goes. */
export const FEED_DAYS = 14;

/** A workout as friends see it: what was trained, how many sets and for how long, where and when, never weights or reps. */
const sharedWorkoutSchema = z.object({
  id: z.uuid(),
  day,
  /** When it started, in the owner's local time. Optional: older apps don't publish it. */
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  /** Where, when the owner has said. */
  place: z.object({ name: z.string().max(80), kind: z.enum(PLACE_KINDS) }).optional(),
  label: z.string().max(80),
  minutes: z.number().int().nonnegative(),
  exercises: z.array(z.object({ exerciseId: z.uuid(), name: z.string().max(80), /** Working sets. Optional: older apps don't publish it. */ sets: z.number().int().positive().optional() })).max(40),
  /** A run, ride, walk or swim: which one (library slug), how far and how long. Optional: older apps don't publish it. */
  activity: z.object({ slug: z.string().max(80), distanceM: z.number().nonnegative().nullable(), seconds: z.number().int().nonnegative().nullable() }).optional(),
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
  /** Minutes trained per week, oldest first, ending with `weekStart`. Optional: older apps don't publish it. */
  weekMinutes: z.array(z.number().int().nonnegative()).max(12).optional(),
  /** Every year, oldest first, without gaps and ending with `weekStart`. Optional: older apps don't publish it. */
  trees: z.array(sharedTreeSchema).max(60).optional(),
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
  "keep-it-up": "Keep it up!",
  "together": "Want to train together?",
  "nicely-done": "Nicely done!",
  "crushed-it": "You crushed it this week",
  "impressed": "I'm impressed",
  "same-again": "Same again next week?",
} as const;
export type CheerId = keyof typeof CHEERS;
/** What to pick from for a friend on the way to their weekly goal, and for one who has reached it. */
export const CHEERS_ON_THE_WAY: readonly CheerId[] = ["got-this", "rooting", "keep-it-up", "together"];
export const CHEERS_GOAL_REACHED: readonly CheerId[] = ["nicely-done", "crushed-it", "impressed", "same-again"];
export const CHEER_IDS = Object.keys(CHEERS) as [CheerId, ...CheerId[]];

/** What a cheer can be answered with, as ready-made as the cheers. The no is a kind one. */
export const CHEER_REPLIES = {
  "thanks": "Thanks!",
  "yes": "I'm in!",
  "later": "Another time",
} as const;
export type CheerReplyId = keyof typeof CHEER_REPLIES;
export const CHEER_REPLY_IDS = Object.keys(CHEER_REPLIES) as [CheerReplyId, ...CheerReplyId[]];
/** Which answers fit a cheer: a question gets a real one, the rest a thank you. */
export function repliesTo(cheer: CheerId): readonly CheerReplyId[] {
  if (cheer === "together") return ["yes", "later"];
  if (cheer === "same-again") return ["yes", "thanks"];
  return ["thanks"];
}
/** How long "Want to train together?" stays on the notifications page without an answer. */
export const QUESTION_DAYS = 7;

export const friendSchema = z.object({
  userId: z.string(),
  name: z.string(),
  /** Null when they've turned sharing off or haven't opened the app since this existed. */
  summary: profileSummarySchema.nullable(),
  updatedAt: z.iso.datetime().nullable(),
  /** High-fives you've already given them, so the buttons can show "sent". */
  givenHighFives: z.array(z.object({ kind: z.enum(HIGH_FIVE_KINDS), ref: z.string() })),
  /** What the user last cheered them on with, and the user's local day: once a day. Optional for lists cached before it existed. */
  lastCheer: z.object({ cheer: z.enum(CHEER_IDS), day }).nullable().optional(),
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
  /** The workout's id, or the week of the streak. Optional: older servers don't send it. */
  ref: z.string().optional(),
  createdAt: z.iso.datetime(),
});
export type ReceivedHighFive = z.infer<typeof receivedHighFiveSchema>;

/** Kept apart from high-fives, whose list older apps read with a fixed set of kinds. */
export const receivedCheerSchema = z.object({
  id: z.uuid(),
  fromName: z.string(),
  cheer: z.enum(CHEER_IDS),
  createdAt: z.iso.datetime(),
  /** Shown before: a question stays until it's answered, but only counts as new once. */
  seen: z.boolean().optional(),
});
export type ReceivedCheer = z.infer<typeof receivedCheerSchema>;

/** A friend's answer to a cheer from the user. `id` is the cheer's. */
export const receivedReplySchema = z.object({
  id: z.uuid(),
  fromName: z.string(),
  cheer: z.enum(CHEER_IDS),
  reply: z.enum(CHEER_REPLY_IDS),
  createdAt: z.iso.datetime(),
});
export type ReceivedReply = z.infer<typeof receivedReplySchema>;

/** Someone who said yes to the user's friend request. */
export const newFriendSchema = z.object({ id: z.uuid(), userId: z.string(), name: z.string(), avatarHash: avatarHashSchema.nullish() });
export type NewFriend = z.infer<typeof newFriendSchema>;

/** Someone who gave a workout a high-five. */
export const highFiverSchema = z.object({ userId: z.string(), name: z.string(), avatarHash: avatarHashSchema.nullish() });
export type HighFiver = z.infer<typeof highFiverSchema>;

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
    /** Who else gave it a high-five; the user's own are in `givenHighFives`. */
    highFives: z.array(highFiverSchema).optional(),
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
  /** Not yet seen, like `highFives` and marked seen with them, and "Want to train together?" until it's answered. Optional for cached lists. */
  cheers: z.array(receivedCheerSchema).optional(),
  /** Friends' answers to the user's cheers, not yet seen. Optional for cached lists. */
  cheerReplies: z.array(receivedReplySchema).optional(),
  /** Accepted the user's friend request, not yet seen. Optional for cached lists. */
  newFriends: z.array(newFriendSchema).optional(),
  /** Routines friends want to share with you, waiting for Accept or Decline (issue #81). Optional for cached lists. */
  routineInvites: z.array(routineShareSchema).optional(),
  /** Workouts friends tagged the user on, waiting for an answer (issue #116). Optional for cached lists. */
  workoutInvites: z.array(partnerInviteSchema).optional(),
  /** What friends did in the last two weeks, newest first. Optional for cached lists. */
  feed: z.array(feedItemSchema).optional(),
  /** Who gave the user's own workouts a high-five, by workout id. Optional for cached lists. */
  workoutHighFives: z.record(z.string(), z.array(highFiverSchema)).optional(),
});
export type FriendsResponse = z.infer<typeof friendsResponseSchema>;

export const friendsBadgeResponseSchema = z.object({
  incoming: z.number().int(),
  highFives: z.number().int(),
  cheers: z.number().int().optional(),
  cheerReplies: z.number().int().optional(),
  newFriends: z.number().int().optional(),
  routineInvites: z.number().int().optional(),
  workoutInvites: z.number().int().optional(),
  /** Who the user can tag on a workout; sent here so the app knows without loading the friends list. */
  partners: z.array(partnerSchema).optional(),
});

export const addFriendRequestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });
export const highFiveRequestSchema = z.object({ kind: z.enum(HIGH_FIVE_KINDS), ref: z.string().min(1).max(64) });

export const cheerReplyRequestSchema = z.object({ reply: z.enum(CHEER_REPLY_IDS) });

export const cheerRequestSchema = z.object({ cheer: z.enum(CHEER_IDS), day });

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
