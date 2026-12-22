import {
  formatSets,
  LAST_SETS_MAX_EXERCISES,
  lastSetsResponseSchema,
  partnerSessionResponseSchema,
  partnerSetSchema,
  routineShareState,
  TRACKING_TYPES,
  VARIANTS,
  type Partner,
  type PartnerSessionResponse,
  type Workout,
} from "@liftlog/shared";
import { z } from "zod";
import { createApi, type Fetch } from "./api";
import type { LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";

/**
 * Training partners in the user's own workouts (issue #82, SPEC: Friends → Training partners).
 * Each person tags their own workout; the tag is part of the workout row and syncs with it. The
 * partner's sets and total are read from the API when needed.
 */

type Clock = () => Date;

export const taggedPartner = (w: Pick<Workout, "partnerUserId" | "partnerName">): Partner | null =>
  w.partnerUserId ? { userId: w.partnerUserId, name: w.partnerName ?? "partner" } : null;

export async function setWorkoutPartner(db: LiftlogDB, workoutId: string, partner: Partner | null, clock: Clock = () => new Date()) {
  await db.workouts.update(workoutId, { partnerUserId: partner?.userId ?? null, partnerName: partner?.name ?? null, updatedAt: clock().toISOString() });
}

/**
 * Whose sets to show in a workout: the partner tagged on it, or without a tag the partner this
 * routine is shared with (either direction). Null when that person isn't a partner (any more).
 */
export async function partnerForSets(db: LiftlogDB, workout: Workout, partners: Partner[]): Promise<Partner | null> {
  if (workout.partnerUserId) return partners.find((p) => p.userId === workout.partnerUserId) ?? null;
  if (!workout.routineId || !partners.length) return null;
  const shares = await db.routineShares.where("routineId").equals(workout.routineId).toArray();
  const others = new Set(shares.filter((s) => routineShareState(s) === "accepted").map((s) => (s.ownerId === workout.userId ? s.friendId : s.ownerId)));
  return partners.find((p) => others.has(p.userId)) ?? null;
}

const lastSetsCache = z.object({
  workoutId: z.string(),
  partnerId: z.string(),
  variant: z.enum(VARIANTS).nullable(),
  /** By exercise id; null = asked, and the partner has no sets for it. */
  exercises: z.record(z.string(), z.object({ tracking: z.enum(TRACKING_TYPES), sets: z.array(partnerSetSchema) }).nullable()),
});
type LastSetsCache = z.infer<typeof lastSetsCache>;

/** The partner's last sets for the workout in progress. Only the latest workout and partner are kept. */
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

/** "Anna last time: 3 × 8 @ 60 kg" per exercise id. */
export async function lastSetsLines(db: LiftlogDB, workout: Workout, partner: Partner): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [id, e] of Object.entries(await cached(db, workout, partner.userId))) {
    if (e?.sets.length) out.set(id, `${partner.name} last time: ${formatSets(e.sets.map((s) => ({ ...s, rpe: null })), e.tracking)}`);
  }
  return out;
}

export const getPartnerSession = (workoutId: string, fetchFn?: Fetch): Promise<PartnerSessionResponse> =>
  createApi(fetchFn).get(`/api/partners/session?workoutId=${workoutId}`, partnerSessionResponseSchema);

/** The workout once the server has this version of it, else null: before that it can't be matched with the partner's. */
export async function syncedFinishedWorkout(db: LiftlogDB, workoutId: string): Promise<Workout | null> {
  const w = (await db.workouts.get(workoutId)) as (Workout & { _dirty?: number }) | undefined;
  return w && w.finishedAt && !w.deletedAt && w._dirty !== 1 ? w : null;
}
