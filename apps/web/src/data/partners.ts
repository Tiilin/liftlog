import {
  buildWorkoutRows,
  formatKg,
  formatSets,
  LAST_SETS_MAX_EXERCISES,
  partnerFields,
  lastSetsResponseSchema,
  partnerInviteDetailSchema,
  partnerSessionResponseSchema,
  partnerSetSchema,
  TRACKING_TYPES,
  VARIANTS,
  type Partner,
  type PartnerInviteAnswer,
  type PartnerInviteDetail,
  type PartnerSessionResponse,
  type PartnerSet,
  type PartnerValues,
  type TrackingType,
  type Workout,
} from "@liftlog/shared";
import { z } from "zod";
import { createApi, type Fetch } from "./api";
import type { LiftlogDB } from "./db";
import { bool, json, localSetting } from "./local-setting";
import { listSets, listWorkoutExercises } from "./workouts";

/**
 * Training together (issues #82 and #116, SPEC: Friends → Training together). The tagged friend
 * ("partner") is part of the workout row and syncs with it; the friend is then asked whether to add
 * the workout to their own history. Their sets and total are read from the API when needed.
 */

type Clock = () => Date;

export const taggedPartner = (w: Pick<Workout, "partnerUserId" | "partnerName">): Partner | null =>
  w.partnerUserId ? { userId: w.partnerUserId, name: w.partnerName ?? "partner" } : null;

/** Tag a friend. `logForPartner` turns logging for both on or off; left out, it stays as it is for the same partner. */
export async function setWorkoutPartner(db: LiftlogDB, workoutId: string, partner: Partner | null, { logForPartner, clock = () => new Date() }: { logForPartner?: boolean; clock?: Clock } = {}) {
  const updatedAt = clock().toISOString();
  const w = await db.workouts.get(workoutId);
  const same = !!partner && w?.partnerUserId === partner.userId;
  if (!same && w?.partnerUserId) {
    // Numbers entered for one person must never end up with the next.
    for (const we of await listWorkoutExercises(db, workoutId)) {
      for (const s of await listSets(db, we.id)) {
        if (s.partnerWeightKg != null || s.partnerReps != null) await db.workoutSets.update(s.id, { partnerWeightKg: null, partnerReps: null, updatedAt });
      }
    }
  }
  await db.workouts.update(workoutId, {
    partnerUserId: partner?.userId ?? null,
    partnerName: partner?.name ?? null,
    logForPartner: partner ? (logForPartner ?? (same ? (w?.logForPartner ?? null) : null)) : null,
    updatedAt,
  });
}

/** Whether the user logged for both last time, so the switch starts where they left it. */
export const logForBoth = localSetting("partner.logForBoth", false, bool);

/** "30 kg × 10" for the values behind a partner's empty fields, by how the user logs the exercise. */
export function formatPartnerValues(v: PartnerValues | undefined, tracking: TrackingType): string {
  if (!v) return "";
  const fields = partnerFields(tracking);
  const kg = fields.includes("partnerWeightKg") && v.partnerWeightKg != null ? `${formatKg(v.partnerWeightKg)} kg` : "";
  const reps = fields.includes("partnerReps") && v.partnerReps != null ? (kg ? `× ${v.partnerReps}` : `${v.partnerReps} reps`) : "";
  return [kg, reps].filter(Boolean).join(" ");
}

const lastSetsCache = z.object({
  workoutId: z.string(),
  partnerId: z.string(),
  variant: z.enum(VARIANTS).nullable(),
  /** By exercise id; null = asked, and the partner has no sets for it. */
  exercises: z.record(z.string(), z.object({ tracking: z.enum(TRACKING_TYPES), sets: z.array(partnerSetSchema) }).nullable()),
});
type LastSetsCache = z.infer<typeof lastSetsCache>;

/** The partner's sets from last time together, for the workout in progress. Only the latest workout and partner are kept. */
const lastSets = localSetting<LastSetsCache, null>("partner.lastSets", null, json(lastSetsCache));

async function cached(db: LiftlogDB, workout: Workout, partnerId: string): Promise<LastSetsCache["exercises"]> {
  const c = await lastSets.get(db);
  return c && c.workoutId === workout.id && c.partnerId === partnerId && c.variant === workout.variant ? c.exercises : {};
}

/** Fetch the partner's last sets for exercises not asked about yet. No request when there are none; throws when offline. */
export async function fetchLastSets(db: LiftlogDB, workout: Workout, partnerId: string, exerciseIds: string[], fetchFn?: Fetch): Promise<void> {
  const known = await cached(db, workout, partnerId);
  const missing = [...new Set(exerciseIds)].filter((id) => !(id in known)).slice(0, LAST_SETS_MAX_EXERCISES);
  if (!missing.length) return;
  const query = new URLSearchParams({ exercises: missing.join(","), ...(workout.variant ? { variant: workout.variant } : {}) });
  const answer = await createApi(fetchFn).get(`/api/partners/${encodeURIComponent(partnerId)}/last-sets?${query}`, lastSetsResponseSchema);
  const found = new Map(answer.exercises.map(({ exerciseId, ...e }) => [exerciseId, e]));
  await db.transaction("rw", db.meta, async () => {
    const exercises = { ...(await cached(db, workout, partnerId)), ...Object.fromEntries(missing.map((id) => [id, found.get(id) ?? null])) };
    await lastSets.set({ workoutId: workout.id, partnerId, variant: workout.variant, exercises }, db);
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
  await answerPartnerInvite(invite.id, keep, fetchFn);
  await db.transaction("rw", db.workouts, db.workoutExercises, db.workoutSets, async () => {
    await db.workouts.add({ ...rows.workout, partnerUserId: invite.from.userId, partnerName: invite.from.name });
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
