import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { ALTERNATIONS, SET_TYPES, TRACKING_TYPES, VARIANTS, WEEK_PARITIES, GOAL_PACES, PLACE_KINDS, type Gear, type LoggedWod, type Routine, type SessionPart, type TargetSet, type TrainingProfile, type Wod, type Workout, type WorkoutSession, type WorkoutSet } from "@liftlog/shared";

// ---------------------------------------------------------------------------
// Auth tables (Better Auth core + passkey plugin). Keys are the field names
// Better Auth expects; columns are snake_case.
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const passkey = pgTable(
  "passkey",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: timestamp("created_at", { withTimezone: true }),
    aaguid: text("aaguid"),
  },
  (t) => [
    index("passkey_user_id_idx").on(t.userId),
    index("passkey_credential_id_idx").on(t.credentialID),
  ],
);

// ---------------------------------------------------------------------------
// App tables. IDs are client-generated UUIDs; every mutable table carries
// created_at / updated_at / deleted_at for incremental sync and soft delete.
// ---------------------------------------------------------------------------

export const setType = pgEnum("set_type", SET_TYPES);
export const trackingType = pgEnum("tracking_type", TRACKING_TYPES);
export const variant = pgEnum("variant", VARIANTS);
export const alternation = pgEnum("alternation", ALTERNATIONS);
export const weekParity = pgEnum("week_parity", WEEK_PARITIES);
export const goalPace = pgEnum("goal_pace", GOAL_PACES);
export const placeKind = pgEnum("place_kind", PLACE_KINDS);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
};

/**
 * Server-assigned time a row was last written by sync. Pull cursors use this,
 * not the client's updatedAt, so a late push from an offline device is still
 * picked up by other devices.
 */
const synced = {
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
};

export const exercises = pgTable(
  "exercises",
  {
    id: uuid("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    primaryMuscles: text("primary_muscles").array().notNull().default([]),
    secondaryMuscles: text("secondary_muscles").array().notNull().default([]),
    equipment: text("equipment"),
    category: text("category").notNull(),
    level: text("level"),
    force: text("force"),
    mechanic: text("mechanic"),
    instructions: text("instructions").array().notNull().default([]),
    imagePaths: text("image_paths").array().notNull().default([]),
    trackingType: trackingType("tracking_type").notNull().default("weight_reps"),
    /** Curated library exercises commonly suitable during pregnancy (issue #15). */
    pregnancyFriendly: boolean("pregnancy_friendly").notNull().default(false),
    /** Library exercises under the Calisthenics chip, across categories (issue #147). */
    calisthenics: boolean("calisthenics").notNull().default(false),
    /** Library exercises under the Functional chip, across categories (issue #202). */
    crossfit: boolean("crossfit").notNull().default(false),
    isCustom: boolean("is_custom").notNull().default(false),
    /** Null for the library, and for an own exercise whose owner deleted their account (then `is_custom` and deleted). */
    ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
    /** Only read for users' own exercises (issue #161); library rows go by `updated_at`. */
    ...synced,
  },
  (t) => [
    unique("exercises_slug_owner_uq").on(t.slug, t.ownerId).nullsNotDistinct(),
    index("exercises_owner_updated_idx").on(t.ownerId, t.updatedAt),
  ],
);

export const routines = pgTable(
  "routines",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    variantsEnabled: boolean("variants_enabled").notNull().default(false),
    alternation: alternation("alternation").notNull().default("weekly"),
    heavyWeekParity: weekParity("heavy_week_parity").notNull().default("even"),
    /** Where it is trained (issue #171). No foreign key, so a place that hasn't arrived yet can't fail a push. */
    placeId: uuid("place_id"),
    /** What it is made of when it isn't just exercises with sets (issue #217): a session's parts, or the one block it is. */
    parts: jsonb("parts").$type<SessionPart[]>(),
    /** The kind of block, or "session". Null = strength. Text, so a new kind needs no migration. */
    type: text("type").$type<NonNullable<Routine["type"]>>(),
    ...timestamps,
    ...synced,
  },
  (t) => [index("routines_user_updated_idx").on(t.userId, t.updatedAt), index("routines_user_synced_idx").on(t.userId, t.syncedAt)],
);

export const routineExercises = pgTable(
  "routine_exercises",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    routineId: uuid("routine_id")
      .notNull()
      .references(() => routines.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    position: integer("position").notNull(),
    restSeconds: integer("rest_seconds"),
    notes: text("notes"),
    /** Consecutive exercises with the same group number form a superset. */
    supersetGroup: integer("superset_group"),
    /** Variant scope: null = used on both heavy and light days, otherwise only on that variant. */
    variant: variant("variant"),
    /** The part of the session it belongs to: an id in the routine's `parts`. */
    partId: uuid("part_id"),
    ...timestamps,
    ...synced,
  },
  (t) => [index("routine_exercises_user_updated_idx").on(t.userId, t.updatedAt), index("routine_exercises_user_synced_idx").on(t.userId, t.syncedAt)],
);

export const routineExerciseTargets = pgTable(
  "routine_exercise_targets",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    routineExerciseId: uuid("routine_exercise_id")
      .notNull()
      .references(() => routineExercises.id, { onDelete: "cascade" }),
    variant: variant("variant").notNull().default("heavy"),
    targetSets: integer("target_sets"),
    targetReps: integer("target_reps"),
    targetWeightKg: real("target_weight_kg"),
    /** For timed exercises (plank) and cardio. */
    targetDurationSeconds: integer("target_duration_seconds"),
    targetDistanceM: real("target_distance_m"),
    /** The plan set by set, when the sets differ (warm-ups, rep ranges, pyramids). Null = every set as above. */
    sets: jsonb("sets").$type<TargetSet[]>(),
    ...timestamps,
    ...synced,
  },
  (t) => [index("routine_exercise_targets_user_updated_idx").on(t.userId, t.updatedAt), index("routine_exercise_targets_user_synced_idx").on(t.userId, t.syncedAt)],
);

export const workouts = pgTable(
  "workouts",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    routineId: uuid("routine_id").references(() => routines.id, { onDelete: "set null" }),
    variant: variant("variant"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    notes: text("notes"),
    /**
     * The friends the user tagged on this workout, with their names then (issues #82 and #132). No
     * foreign key: a stale id must never fail a sync push. Only acted on while they are friends.
     */
    morePartners: jsonb("more_partners").$type<NonNullable<Workout["morePartners"]>>(),
    /** The activity on Garmin it came from (issue #192), and what the watch knew besides distance and time. */
    garminActivityId: text("garmin_activity_id"),
    avgHeartRate: integer("avg_heart_rate"),
    climbM: integer("climb_m"),
    /** What was done and how it went, for a workout of the day (issue #203). It has no exercises or sets. */
    wod: jsonb("wod").$type<LoggedWod>(),
    /** Its parts and how they went, for a workout made of several (issue #217). A WOD in it is in `wod`. */
    session: jsonb("session").$type<WorkoutSession>(),
    /** Stretching done right after it: how long, and which ones (issue #284). */
    stretch: jsonb("stretch").$type<NonNullable<Workout["stretch"]>>(),
    /** Where it was done; `NOWHERE` when the user would rather not say, null counts as the routine's place. No foreign key, like on routines. */
    placeId: uuid("place_id"),
    ...timestamps,
    ...synced,
  },
  (t) => [index("workouts_user_updated_idx").on(t.userId, t.updatedAt), index("workouts_user_synced_idx").on(t.userId, t.syncedAt)],
);

export const workoutExercises = pgTable(
  "workout_exercises",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    position: integer("position").notNull(),
    notes: text("notes"),
    /** Consecutive exercises with the same group number form a superset. */
    supersetGroup: integer("superset_group"),
    /** The part of the workout it belongs to: an id in its `session`. */
    partId: uuid("part_id"),
    ...timestamps,
    ...synced,
  },
  (t) => [index("workout_exercises_user_updated_idx").on(t.userId, t.updatedAt), index("workout_exercises_user_synced_idx").on(t.userId, t.syncedAt)],
);

export const workoutSets = pgTable(
  "workout_sets",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workoutExerciseId: uuid("workout_exercise_id")
      .notNull()
      .references(() => workoutExercises.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    setType: setType("set_type").notNull().default("normal"),
    weightKg: real("weight_kg"),
    reps: integer("reps"),
    durationSeconds: integer("duration_seconds"),
    distanceM: real("distance_m"),
    rpe: real("rpe"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** The tagged friends' weight and reps on this set by user id, when the user logs for them too (issue #111). */
    morePartnerSets: jsonb("more_partner_sets").$type<NonNullable<WorkoutSet["morePartnerSets"]>>(),
    ...timestamps,
    ...synced,
  },
  (t) => [index("workout_sets_user_updated_idx").on(t.userId, t.updatedAt), index("workout_sets_user_synced_idx").on(t.userId, t.syncedAt)],
);
export * from "./oauth-schema";

// ---------------------------------------------------------------------------
// Invites: who may create an account (besides ALLOWED_EMAILS / ADMIN_EMAILS).
// ---------------------------------------------------------------------------

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stored lowercase. */
    email: text("email").notNull(),
    invitedBy: text("invited_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("invites_email_idx").on(t.email)],
);

/** Settings for the whole app, changed by admins. A missing row means the default. */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Social: per-user profile settings + published summary, friendships, high-fives.
// ---------------------------------------------------------------------------

export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  weeklyGoal: integer("weekly_goal").notNull().default(3),
  shareProfile: boolean("share_profile").notNull().default(true),
  shareRecords: boolean("share_records").notNull().default(true),
  /** ProfileSummary JSON published by the user's app. */
  summary: jsonb("summary"),
  summaryUpdatedAt: timestamp("summary_updated_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  /** Push notification types (all off until the user enables notifications). */
  notifyFriends: boolean("notify_friends").notNull().default(false),
  notifyNudges: boolean("notify_nudges").notNull().default(false),
  notifySummary: boolean("notify_summary").notNull().default(false),
  /** IANA time zone of the user's device, so scheduled pushes land at a local hour. */
  timeZone: text("time_zone"),
  /** Local day ("YYYY-MM-DD") of the last nudge, so the hourly job sends at most one a day. */
  lastNudgeDay: text("last_nudge_day"),
  /** Week start of the last Friday summary sent. */
  lastSummaryWeek: text("last_summary_week"),
});

/** Web Push subscriptions, one per device/browser. Removed when the push service says 404/410. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_idx").on(t.endpoint), index("push_subscriptions_user_idx").on(t.userId)],
);

export const friendships = pgTable(
  "friendships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Null while pending. */
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** When the requester saw that it was accepted. */
    acceptedSeenAt: timestamp("accepted_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One row per pair, whichever direction it was asked in.
    uniqueIndex("friendships_pair_idx").on(sql`least(${t.requesterId}, ${t.addresseeId})`, sql`greatest(${t.requesterId}, ${t.addresseeId})`),
    index("friendships_addressee_idx").on(t.addresseeId),
  ],
);

export const highFives = pgTable(
  "high_fives",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** Week start (streak) or workout id. */
    ref: text("ref").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    seenAt: timestamp("seen_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("high_fives_once_idx").on(t.fromUserId, t.toUserId, t.kind, t.ref), index("high_fives_to_idx").on(t.toUserId)],
);

/** A friend cheering another on with one of the ready-made phrases (`CHEERS` in shared), at most once a day. Server-only. */
export const cheers = pgTable(
  "cheers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Id of the phrase. */
    cheer: text("cheer").notNull(),
    /** The sender's local day, YYYY-MM-DD. */
    day: text("day").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    /** The receiver's answer (id in `CHEER_REPLIES`), and when the sender saw it. */
    reply: text("reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    replySeenAt: timestamp("reply_seen_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("cheers_once_a_day_idx").on(t.fromUserId, t.toUserId, t.day), index("cheers_to_idx").on(t.toUserId)],
);

/**
 * A routine shared with a friend (issue #81). The friend subscribes to the owner's routine: once
 * accepted, its rows sync to the friend's devices read-only and follow the owner's edits. Server-only
 * (reached through /api/routine-shares and listed in sync pulls), so ids are generated here.
 * One row per routine and friend; sharing again after it ended reopens the same row as a new invite.
 */
export const routineShares = pgTable(
  "routine_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    routineId: uuid("routine_id")
      .notNull()
      .references(() => routines.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    friendId: text("friend_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Null while the invite is pending. */
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** Declined, revoked by the owner, unsubscribed by the friend, or the friendship ended. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Server clock of the last change; sync pulls send shares changed after their cursor. */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("routine_shares_routine_friend_idx").on(t.routineId, t.friendId),
    index("routine_shares_friend_idx").on(t.friendId, t.updatedAt),
    index("routine_shares_owner_idx").on(t.ownerId, t.updatedAt),
  ],
);

/**
 * Two friends' workouts of the same session (issue #82). Server-only. Inserting the row
 * claims the one push about it. It counts only while both workouts exist and tag each other.
 */
export const partnerSessions = pgTable(
  "partner_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The workout of the user with the lower id, so a pair always lands in the same columns. */
    workoutAId: uuid("workout_a_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    workoutBId: uuid("workout_b_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("partner_sessions_pair_idx").on(t.workoutAId, t.workoutBId), index("partner_sessions_workout_b_idx").on(t.workoutBId)],
);

/**
 * The question to a friend tagged on a workout: add it to your own history? (issue #116.) Server-only.
 * One row per workout and friend, so nobody is asked twice, and a workout they deleted isn't offered again.
 */
export const partnerLoggedWorkouts = pgTable("partner_logged_workouts", {
  /** The workout of the user who tagged the friend. */
  workoutId: uuid("workout_id")
    .notNull()
    .references(() => workouts.id, { onDelete: "cascade" }),
  /** Who is asked. */
  partnerId: text("partner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Null only for workouts handled before issue #116; those are never asked about. */
  askedAt: timestamp("asked_at", { withTimezone: true }),
  /** One of PARTNER_INVITE_ANSWERS; null while the question is open. */
  answer: text("answer"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.workoutId, t.partnerId] }), index("partner_logged_workouts_partner_idx").on(t.partnerId)]);

/** Per-user choices for an exercise, e.g. logging a plank with weight. Synced like workouts. */
export const exercisePrefs = pgTable(
  "exercise_prefs",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    /** Null = use the exercise's own tracking type. */
    trackingType: trackingType("tracking_type"),
    ...timestamps,
    ...synced,
  },
  (t) => [index("exercise_prefs_user_updated_idx").on(t.userId, t.updatedAt), index("exercise_prefs_user_synced_idx").on(t.userId, t.syncedAt)],
);

/**
 * Body weight log (issue #4): one row per weigh-in, synced like workouts. `measured_at` is the
 * moment of the weigh-in (the app shows and charts it by local day).
 */
export const bodyWeights = pgTable(
  "body_weights",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    weightKg: real("weight_kg").notNull(),
    notes: text("notes"),
    ...timestamps,
    ...synced,
  },
  (t) => [index("body_weights_user_measured_idx").on(t.userId, t.measuredAt), index("body_weights_user_synced_idx").on(t.userId, t.syncedAt)],
);

/** Goals for smart progression (issue #156): a weight per exercise and how fast to get there. Synced like workouts. */
export const exerciseGoals = pgTable(
  "exercise_goals",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    pace: goalPace("pace").notNull(),
    kg: real("kg").notNull(),
    startKg: real("start_kg").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    /** When a goal weight here was first reached; kept when the goal is changed or removed (issue #211). */
    reachedAt: timestamp("reached_at", { withTimezone: true }),
    ...timestamps,
    ...synced,
  },
  (t) => [index("exercise_goals_user_synced_idx").on(t.userId, t.syncedAt)],
);

/** Where the user trains and what is there (issue #171). Synced like workouts. */
export const places = pgTable(
  "places",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: placeKind("kind").notNull(),
    gear: jsonb("gear").$type<Gear[]>().notNull(),
    /** Null: a full rack. */
    dumbbells: jsonb("dumbbells").$type<number[]>(),
    kettlebells: jsonb("kettlebells").$type<number[]>(),
    barKg: real("bar_kg").notNull(),
    platesKg: jsonb("plates_kg").$type<number[]>().notNull(),
    maxBarKg: real("max_bar_kg"),
    ...timestamps,
    ...synced,
  },
  (t) => [index("places_user_synced_idx").on(t.userId, t.syncedAt)],
);

/** Workouts of the day the user made or kept (issue #203). The well-known and daily ones live in the app. */
export const wods = pgTable(
  "wods",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    wod: jsonb("wod").$type<Wod>().notNull(),
    ...timestamps,
    ...synced,
  },
  (t) => [index("wods_user_synced_idx").on(t.userId, t.syncedAt)],
);

/** What the user trains and how (issue #216), which the week is made from on the phone. Synced like workouts. */
export const trainingProfiles = pgTable(
  "training_profiles",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profile: jsonb("profile").$type<TrainingProfile>().notNull(),
    ...timestamps,
    ...synced,
  },
  (t) => [index("training_profiles_user_synced_idx").on(t.userId, t.syncedAt)],
);

/** Postgres `bytea`; postgres.js returns a Buffer, PGlite a Uint8Array (both are Uint8Arrays). */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

/**
 * Profile pictures (issue #11): one small square image per user, resized on the phone
 * (256 px WebP or JPEG). Stored in Postgres to keep the database portable. Served by
 * `GET /api/avatars/<userId>/<hash>` with an immutable cache header; `hash` changes with the image.
 */
export const userAvatars = pgTable("user_avatars", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  hash: text("hash").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A user's connection to Garmin (issue #192). Server-only: the key is encrypted (`apps/api/src/garmin.ts`)
 * and never leaves the server. Disconnecting deletes the row.
 */
export const garminConnections = pgTable("garmin_connections", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  /** Garmin's access token, encrypted too. Lasts a day, and Garmin limits how often a new one may be fetched. */
  token: text("token"),
  /** Add new activities without asking. */
  auto: boolean("auto").notNull().default(true),
  /** When the user first chose what to bring over; nothing is added by itself before that. */
  startedAt: timestamp("started_at", { withTimezone: true }),
  /** Garmin's ids of activities the user turned down. */
  skipped: jsonb("skipped").$type<string[]>().notNull().default([]),
  /** How much of a UTC day's requests to Garmin went to this user, so that one can't use up everyone's. */
  usageDay: text("usage_day"),
  usageRequests: integer("usage_requests").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Requests to Garmin per UTC day, all users together, to stay within the proxy's free plan (issue #208). */
export const garminUsage = pgTable("garmin_usage", {
  day: text("day").primaryKey(),
  requests: integer("requests").notNull().default(0),
  bytes: integer("bytes").notNull().default(0),
});
