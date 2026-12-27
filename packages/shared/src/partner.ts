import { z } from "zod";
import { SET_TYPES, TRACKING_TYPES, VARIANTS, type TrackingType } from "./enums";
import { taggedPartnerSchema, type Workout, type WorkoutSet } from "./workout";

/**
 * Training together (issues #82, #111 and #116). "Partner" is the friend tagged on a workout. Two
 * friends only ever see sets from workouts they did together; notes, RPE and body weight never.
 */

export const partnerSchema = z.object({ userId: z.string(), name: z.string() });
export type Partner = z.infer<typeof partnerSchema>;

/** At most this many friends on a workout, so the lines under each set still fit on a phone. */
export const MAX_PARTNERS = 3;

export interface TaggedPartner {
  /** Null for someone who trained along but isn't a friend: a name and nothing else. */
  userId: string | null;
  name: string;
  /** The user logs their sets on this phone too. */
  log: boolean;
}
/** A tagged friend, as opposed to someone who is only named. */
export type TaggedFriend = TaggedPartner & { userId: string };
export const isTaggedFriend = (p: TaggedPartner): p is TaggedFriend => p.userId !== null;

type PartnerColumns = Pick<Workout, "partnerUserId" | "partnerName" | "logForPartner" | "morePartners">;

/**
 * Everyone tagged on a workout. The first friend lives in the original columns, which older apps
 * read and write; the others in `morePartners` (issue #132).
 */
export function workoutPartners(w: PartnerColumns): TaggedPartner[] {
  const first: TaggedPartner[] = w.partnerUserId ? [{ userId: w.partnerUserId, name: w.partnerName ?? "partner", log: !!w.logForPartner }] : [];
  // An older app may have moved one of the others to the first place.
  const more = (w.morePartners ?? []).filter((p) => p.userId === null || p.userId !== w.partnerUserId);
  return [...first, ...more.map((p) => ({ userId: p.userId, name: p.name, log: !!p.log }))];
}

/** The columns for these people, the reverse of `workoutPartners()`. */
export function partnerColumns(partners: readonly TaggedPartner[]): Required<PartnerColumns> {
  const first = partners.find(isTaggedFriend);
  return {
    partnerUserId: first?.userId ?? null,
    partnerName: first?.name ?? null,
    logForPartner: first ? first.log : null,
    // Never null: that is how a row from an older app looks, and the server then keeps what it has.
    morePartners: partners.filter((p) => p !== first).map(({ userId, name, log }) => ({ userId, name, ...(log ? { log } : {}) })),
  };
}

type PartnerSetColumns = Pick<WorkoutSet, "partnerWeightKg" | "partnerReps" | "morePartnerSets">;

/** The set with `userId`'s numbers as the partner's, wherever they are stored. */
export function setAsPartner<S extends PartnerSetColumns>(set: S, workout: Pick<Workout, "partnerUserId">, userId: string): S & { partnerWeightKg: number | null; partnerReps: number | null } {
  const more = set.morePartnerSets?.[userId];
  const own = workout.partnerUserId === userId;
  return { ...set, partnerWeightKg: (own ? set.partnerWeightKg : null) ?? more?.weightKg ?? null, partnerReps: (own ? set.partnerReps : null) ?? more?.reps ?? null };
}

/** The columns of a set for these friends' numbers, the reverse of `setAsPartner()`. */
export function partnerSetColumns(workout: Pick<Workout, "partnerUserId">, values: ReadonlyMap<string, { partnerWeightKg: number | null; partnerReps: number | null }>): Required<PartnerSetColumns> {
  const first = workout.partnerUserId ? values.get(workout.partnerUserId) : undefined;
  return {
    partnerWeightKg: first?.partnerWeightKg ?? null,
    partnerReps: first?.partnerReps ?? null,
    morePartnerSets: Object.fromEntries(
      [...values].filter(([id, v]) => id !== workout.partnerUserId && (v.partnerWeightKg != null || v.partnerReps != null)).map(([id, v]) => [id, { weightKg: v.partnerWeightKg, reps: v.partnerReps }]),
    ),
  };
}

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

/** Working sets from the partner's latest workout together with the user, per exercise; exercises without any are left out. */
export const lastSetsResponseSchema = z.object({
  exercises: z.array(z.object({ exerciseId: z.uuid(), tracking: z.enum(TRACKING_TYPES), sets: z.array(partnerSetSchema) })),
});
export type LastSetsResponse = z.infer<typeof lastSetsResponseSchema>;

export const partnerSessionResponseSchema = z.object({
  /**
   * The others' workouts of the same session: their total lifted, as one number for all of them.
   * `name` is everyone in one text, for older apps; `names` is missing from an older API.
   */
  linked: partnerSchema.extend({ names: z.array(z.string()).optional(), volumeKg: z.number().nonnegative() }).nullable(),
  /** A friend tagged the user on a workout at the same time, and isn't tagged on this one yet. */
  suggestion: partnerSchema.nullable(),
  /** This friend logged the user's sets for the session too, and the user has yet to choose which workout to keep. */
  conflictWith: z.string().optional(),
});
export type PartnerSessionResponse = z.infer<typeof partnerSessionResponseSchema>;

/**
 * Logging for both on one phone (issue #111): same exercises and sets, only weight and reps differ.
 * These are the fields the partner has of their own; time and distance are the same for both.
 */
export function partnerFields(tracking: TrackingType): ("partnerWeightKg" | "partnerReps")[] {
  switch (tracking) {
    case "weight_reps":
      return ["partnerWeightKg", "partnerReps"];
    case "reps_only":
      return ["partnerReps"];
    case "weight_distance":
      return ["partnerWeightKg"];
    default:
      return [];
  }
}

type PartnerSetSource = Pick<WorkoutSet, "weightKg" | "reps" | "durationSeconds" | "distanceM" | "partnerWeightKg" | "partnerReps">;

/** The partner's version of a set the user logged, or null when there is nothing in it for them. */
export function partnerSetValues(set: PartnerSetSource, tracking: TrackingType): Pick<WorkoutSet, "weightKg" | "reps" | "durationSeconds" | "distanceM"> | null {
  const own = partnerFields(tracking);
  if (own.length && own.every((f) => set[f] == null)) return null;
  const has = (f: (typeof own)[number]) => own.includes(f);
  return {
    weightKg: has("partnerWeightKg") ? (set.partnerWeightKg ?? null) : null,
    reps: has("partnerReps") ? (set.partnerReps ?? null) : null,
    durationSeconds: set.durationSeconds,
    distanceM: set.distanceM,
  };
}

export interface PartnerValues {
  partnerWeightKg: number | null;
  partnerReps: number | null;
  /** These are simply the user's own numbers for the set, so they follow when the user changes theirs. */
  same: boolean;
}

type PrefillSet = Pick<WorkoutSet, "id" | "setType" | "weightKg" | "reps" | "partnerWeightKg" | "partnerReps">;

/**
 * What the partner's empty fields stand for, per set id. In order: the same working set of the last
 * workout together, what they did on the set before it when that differs from the user (warm-ups
 * follow warm-ups), and otherwise the user's own numbers. `previous` holds the user's sets from last
 * time by position, which their own empty fields stand for.
 */
export function partnerPrefill(sets: readonly PrefillSet[], last: readonly PartnerSet[] | undefined, previous: readonly Pick<WorkoutSet, "weightKg" | "reps">[] = []): Map<string, PartnerValues> {
  const out = new Map<string, PartnerValues>();
  const before: { warmup?: PartnerValues; working?: PartnerValues } = {};
  let n = 0;
  for (const [i, s] of sets.entries()) {
    const kind = s.setType === "warmup" ? "warmup" : "working";
    const then = kind === "working" ? last?.[n++] : undefined;
    const users: PartnerValues = { partnerWeightKg: s.weightKg ?? previous[i]?.weightKg ?? null, partnerReps: s.reps ?? previous[i]?.reps ?? null, same: true };
    const fill = then ? { partnerWeightKg: then.weightKg, partnerReps: then.reps, same: false } : (before[kind] ?? users);
    out.set(s.id, fill);
    const did = { partnerWeightKg: s.partnerWeightKg ?? fill.partnerWeightKg, partnerReps: s.partnerReps ?? fill.partnerReps, same: false };
    const differs = did.partnerWeightKg !== users.partnerWeightKg || did.partnerReps !== users.partnerReps;
    before[kind] = !fill.same || differs ? did : undefined;
  }
  return out;
}

/**
 * A friend tagged the user on a workout (issue #116): the user is asked whether to add it to their
 * own history. When they have a workout of their own from the same time, they choose between their
 * own, the friend's version and both. Nothing is saved for them until they have answered.
 */
export const PARTNER_INVITE_ANSWERS = ["mine", "theirs", "both"] as const;
export type PartnerInviteAnswer = (typeof PARTNER_INVITE_ANSWERS)[number];
export const partnerInviteAnswerSchema = z.object({ keep: z.enum(PARTNER_INVITE_ANSWERS) });

const amountSchema = z.object({ exercises: z.number().int(), sets: z.number().int() });
/** An open question, for the Friends page. `id` is the friend's workout. */
export const partnerInviteSchema = z.object({
  id: z.uuid(),
  fromName: z.string(),
  /** The others in the workout; `userId` only for the user's own friends. Missing from an older API. */
  others: z.array(taggedPartnerSchema.omit({ log: true })).optional(),
  startedAt: z.iso.datetime(),
  theirs: amountSchema,
  /** The user's own workout from the same time, if there is one. */
  mine: amountSchema.nullable(),
});
export type PartnerInvite = z.infer<typeof partnerInviteSchema>;

/** The whole suggested workout, with the user's numbers as far as they are known, to check before saving. */
export const partnerInviteDetailSchema = partnerInviteSchema.extend({
  from: partnerSchema,
  finishedAt: z.iso.datetime(),
  variant: z.enum(VARIANTS).nullable(),
  /** Only a routine the user can open. */
  routineId: z.uuid().nullable(),
  exercises: z.array(
    z.object({
      exerciseId: z.uuid(),
      name: z.string(),
      tracking: z.enum(TRACKING_TYPES),
      supersetGroup: z.number().int().nullable(),
      sets: z.array(partnerSetSchema.extend({ completedAt: z.iso.datetime() })),
    }),
  ),
});
export type PartnerInviteDetail = z.infer<typeof partnerInviteDetailSchema>;

/** Name on a workout for someone who has deleted their account. */
export const FORMER_FRIEND = "Former friend";
