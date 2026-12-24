import {
  buildWorkoutRows,
  formatKg,
  formatNames,
  formatSets,
  isTaggedFriend,
  LAST_SETS_MAX_EXERCISES,
  MAX_PARTNERS,
  partnerColumns,
  partnerFields,
  lastSetsResponseSchema,
  partnerInviteDetailSchema,
  partnerSessionResponseSchema,
  partnerSetColumns,
  partnerSetSchema,
  setAsPartner,
  TRACKING_TYPES,
  VARIANTS,
  workoutPartners,
  type Partner,
  type PartnerInviteAnswer,
  type PartnerInviteDetail,
  type PartnerSessionResponse,
  type PartnerSet,
  type PartnerValues,
  type TaggedPartner,
  type TrackingType,
  type Workout,
} from "@liftlog/shared";
import { z } from "zod";
import { createApi, type Fetch } from "./api";
import type { LiftlogDB } from "./db";
import { bool, json, localSetting } from "./local-setting";
import { listSets, listWorkoutExercises } from "./workouts";

/**
 * Training together (issues #82 and #116, SPEC: Friends → Training together). The tagged friends
 * ("partners") are part of the workout row and sync with it; each is then asked whether to add the
 * workout to their own history. Their sets and total are read from the API when needed.
 */

type Clock = () => Date;

/** "with Anna and Björn", or "" for a workout alone. */
export const withPartners = (w: Parameters<typeof workoutPartners>[0]): string => {
  const names = workoutPartners(w).map((p) => p.name);
  return names.length ? `with ${formatNames(names)}` : "";
};

/** A new list of tags, or how to get it from the current one, so two quick changes don't undo each other. */
export type PartnerChange = TaggedPartner[] | ((now: TaggedPartner[]) => TaggedPartner[]);

/** Tag these people, at most three. Numbers entered for someone who stays are kept; for someone taken out they are cleared. */
export async function setWorkoutPartners(db: LiftlogDB, workoutId: string, change: PartnerChange, { clock = () => new Date() }: { clock?: Clock } = {}) {
  const updatedAt = clock().toISOString();
  await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    const before = await db.workouts.get(workoutId);
    if (!before) return;
    const partners = typeof change === "function" ? change(workoutPartners(before)) : change;
    const columns = partnerColumns(partners.slice(0, MAX_PARTNERS));
    const ids = (w: Parameters<typeof workoutPartners>[0]) => workoutPartners(w).filter(isTaggedFriend).map((p) => p.userId);
    const now = ids(columns);
    if (ids(before).join() !== now.join()) {
      // Numbers entered for one person must never end up with the next, and which column they are in goes by place.
      for (const we of await listWorkoutExercises(db, workoutId)) {
        for (const s of await listSets(db, we.id)) {
          if (s.partnerWeightKg == null && s.partnerReps == null && !Object.keys(s.morePartnerSets ?? {}).length) continue;
          await db.workoutSets.update(s.id, { ...partnerSetColumns(columns, new Map(now.map((id) => [id, setAsPartner(s, before, id)]))), updatedAt });
        }
      }
    }
    await db.workouts.update(workoutId, { ...columns, updatedAt });
  });
}

/** Whether the user logged for a friend last time, by user id, so the switch starts where they left it. */
const logFor = localSetting("partner.logFor", {}, json(z.record(z.string(), z.boolean())));
/** The choice from when there was one for everybody; still the start for a friend without their own. */
const logForBoth = localSetting("partner.logForBoth", false, bool);

export function useLogsFor() {
  const byFriend = logFor.use();
  const both = logForBoth.use();
  return {
    logsFor: (friendId: string): boolean => (byFriend as Record<string, boolean>)[friendId] ?? both,
    remember: async (friendId: string, log: boolean) => logFor.set({ ...(await logFor.get()), [friendId]: log }),
  };
}

/** "30 kg × 10" for the values behind a partner's empty fields, by how the user logs the exercise. */
export function formatPartnerValues(v: PartnerValues | undefined, tracking: TrackingType): string {
  if (!v) return "";
  const fields = partnerFields(tracking);
  const kg = fields.includes("partnerWeightKg") && v.partnerWeightKg != null ? `${formatKg(v.partnerWeightKg)} kg` : "";
  const reps = fields.includes("partnerReps") && v.partnerReps != null ? (kg ? `× ${v.partnerReps}` : `${v.partnerReps} reps`) : "";
  return [kg, reps].filter(Boolean).join(" ");
}

/** By exercise id; null = asked, and the friend has no sets for it. */
const askedExercises = z.record(z.string(), z.object({ tracking: z.enum(TRACKING_TYPES), sets: z.array(partnerSetSchema) }).nullable());
const lastSetsCache = z.object({
  workoutId: z.string(),
  variant: z.enum(VARIANTS).nullable(),
  /** By friend. */
  friends: z.record(z.string(), askedExercises),
});
type LastSetsCache = z.infer<typeof lastSetsCache>;

/** Friends' sets from last time together, for the workout in progress. Only the latest workout is kept. */
const lastSets = localSetting<LastSetsCache, null>("partner.lastSetsByFriend", null, json(lastSetsCache));

async function cachedFriends(db: LiftlogDB, workout: Workout): Promise<LastSetsCache["friends"]> {
  const c = await lastSets.get(db);
  return c && c.workoutId === workout.id && c.variant === workout.variant ? c.friends : {};
}
const cached = async (db: LiftlogDB, workout: Workout, partnerId: string) => (await cachedFriends(db, workout))[partnerId] ?? {};

/** Fetch the partner's last sets for exercises not asked about yet. No request when there are none; throws when offline. */
export async function fetchLastSets(db: LiftlogDB, workout: Workout, partnerId: string, exerciseIds: string[], fetchFn?: Fetch): Promise<void> {
  const known = await cached(db, workout, partnerId);
  const missing = [...new Set(exerciseIds)].filter((id) => !(id in known)).slice(0, LAST_SETS_MAX_EXERCISES);
  if (!missing.length) return;
  const query = new URLSearchParams({ exercises: missing.join(","), ...(workout.variant ? { variant: workout.variant } : {}) });
  const answer = await createApi(fetchFn).get(`/api/partners/${encodeURIComponent(partnerId)}/last-sets?${query}`, lastSetsResponseSchema);
  const found = new Map(answer.exercises.map(({ exerciseId, ...e }) => [exerciseId, e]));
  await db.transaction("rw", db.meta, async () => {
    const friends = await cachedFriends(db, workout);
    const exercises = { ...friends[partnerId], ...Object.fromEntries(missing.map((id) => [id, found.get(id) ?? null])) };
    await lastSets.set({ workoutId: workout.id, variant: workout.variant, friends: { ...friends, [partnerId]: exercises } }, db);
  });
}

/** The partner's last working sets per exercise id, as far as they are on this phone. */
export async function lastSetsByExercise(db: LiftlogDB, workout: Workout, partner: Partner): Promise<Map<string, PartnerSet[]>> {
  return new Map(Object.entries(await cached(db, workout, partner.userId)).flatMap(([id, e]) => (e ? [[id, e.sets] as const] : [])));
}

/** "Anna last time: 3 × 8 @ 60 kg" per exercise id. */
export async function lastSetsLines(db: LiftlogDB, workout: Workout, partner: Partner): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [id, e] of Object.entries(await cached(db, workout, partner.userId))) {
    if (e?.sets.length) out.set(id, `${partner.name} last time: ${formatSets(e.sets.map((s) => ({ ...s, rpe: null })), e.tracking)}`);
  }
  return out;
}

export const getPartnerInvite = (workoutId: string, fetchFn?: Fetch): Promise<PartnerInviteDetail> =>
  createApi(fetchFn).get(`/api/partners/invites/${workoutId}`, partnerInviteDetailSchema);

/** Close the question about a friend's workout. "mine" adds nothing; for the others, use `addInvitedWorkout()`. */
export const answerPartnerInvite = (workoutId: string, keep: PartnerInviteAnswer, fetchFn?: Fetch): Promise<void> =>
  createApi(fetchFn).send("POST", `/api/partners/invites/${workoutId}`, { keep });

/**
 * Save a friend's workout as the user's own, with the numbers they settled on (issue #116). The
 * answer goes first: only one device gets to give it, so the workout is never added twice.
 */
export async function addInvitedWorkout(
  db: LiftlogDB,
  userId: string,
  invite: PartnerInviteDetail,
  { keep = "theirs", fetchFn, clock = () => new Date() }: { keep?: "theirs" | "both"; fetchFn?: Fetch; clock?: Clock } = {},
): Promise<string> {
  const { routineId, variant, startedAt, finishedAt } = invite;
  const rows = buildWorkoutRows(
    { routineId, variant, startedAt, finishedAt, exercises: invite.exercises.filter((e) => e.sets.length) },
    { userId, now: clock().toISOString(), newId: () => crypto.randomUUID() },
  );
  const partners = [invite.from, ...(invite.others ?? [])].map((p) => ({ ...p, log: false }));
  await answerPartnerInvite(invite.id, keep, fetchFn);
  await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    await db.workouts.add({ ...rows.workout, ...partnerColumns(partners) });
    await db.workoutExercises.bulkAdd(rows.workoutExercises);
    await db.workoutSets.bulkAdd(rows.workoutSets);
  });
  return rows.workout.id;
}

export const getPartnerSession = (workoutId: string, fetchFn?: Fetch): Promise<PartnerSessionResponse> =>
  createApi(fetchFn).get(`/api/partners/session?workoutId=${workoutId}`, partnerSessionResponseSchema);

/** The workout once the server has this version of it, else null: before that it can't be matched with the partner's. */
export async function syncedFinishedWorkout(db: LiftlogDB, workoutId: string): Promise<Workout | null> {
  const w = (await db.workouts.get(workoutId)) as (Workout & { _dirty?: number }) | undefined;
  return w && w.finishedAt && !w.deletedAt && w._dirty !== 1 ? w : null;
}
