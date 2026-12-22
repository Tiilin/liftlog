import { schema } from "@liftlog/db";
import {
  effectiveTracking,
  formatTogether,
  lastSetsQuerySchema,
  lastSetsResponseSchema,
  PARTNER_SESSION_WINDOW_MS,
  partnerSessionResponseSchema,
  workoutVolume,
  type Partner,
  type Variant,
} from "@liftlog/shared";
import { and, asc, desc, eq, exists, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { z } from "zod";
import type { AnyDb } from "./auth";
import type { Push } from "./push";
import { displayName } from "./routine-shares";

/**
 * Training partners (issue #82, SPEC: Friends → Training partners). Partners see each other's last
 * sets and total lifted; every read here checks that the partnership is open right now.
 */

const { exercisePrefs, exercises, friendships, partnerSessions, user, workouts, workoutExercises, workoutSets } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };
type WorkoutRow = typeof workouts.$inferSelect;

/** A linked session tagged long after the fact (e.g. an old workout edited) isn't news: no push. */
const PUSH_MAX_AGE_MS = 24 * 3600_000;

/** The user's training partners (both agreed, still friends), by name. */
export async function loadPartners(db: AnyDb, me: string): Promise<Partner[]> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(friendships)
    .innerJoin(user, and(ne(user.id, me), or(eq(user.id, friendships.requesterId), eq(user.id, friendships.addresseeId))))
    .where(and(isNotNull(friendships.acceptedAt), isNotNull(friendships.partnerAcceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
  return rows.map((r) => ({ userId: r.id, name: displayName(r.name, r.email) })).sort((a, b) => a.name.localeCompare(b.name));
}

const wa = alias(workouts, "partner_workout_a");
const wb = alias(workouts, "partner_workout_b");
/** Both workouts still exist and tag each other. */
const stillLinked = and(isNull(wa.deletedAt), isNull(wb.deletedAt), eq(wa.partnerUserId, wb.userId), eq(wb.partnerUserId, wa.userId));
const linkedSessions = (db: AnyDb) =>
  db
    .select({ a: wa, b: wb })
    .from(partnerSessions)
    .innerJoin(wa, eq(wa.id, partnerSessions.workoutAId))
    .innerJoin(wb, eq(wb.id, partnerSessions.workoutBId))
    .$dynamic();

/** Number of linked workouts per partner. */
export async function workoutsTogether(db: AnyDb, me: string): Promise<Map<string, number>> {
  const other = sql<string>`case when ${wa.userId} = ${me} then ${wb.userId} else ${wa.userId} end`.as("other_user");
  const rows = await db
    .select({ other, n: sql<number>`count(*)::int` })
    .from(partnerSessions)
    .innerJoin(wa, eq(wa.id, partnerSessions.workoutAId))
    .innerJoin(wb, eq(wb.id, partnerSessions.workoutBId))
    .where(and(stillLinked, or(eq(wa.userId, me), eq(wb.userId, me))))
    .groupBy(sql`other_user`);
  return new Map(rows.map((r) => [r.other, r.n]));
}

/** The partner's workout linked to this one, if any. */
async function linkedWorkout(db: AnyDb, workoutId: string): Promise<WorkoutRow | null> {
  const [row] = await linkedSessions(db).where(and(stillLinked, or(eq(wa.id, workoutId), eq(wb.id, workoutId))));
  return row ? (row.a.id === workoutId ? row.b : row.a) : null;
}

/**
 * Finished workouts by `partnerIds` that tag `mine`'s owner, started within the window and aren't
 * linked to another workout. Closest start first.
 */
async function matchingWorkouts(db: AnyDb, mine: WorkoutRow, partnerIds: string[]): Promise<WorkoutRow[]> {
  if (!partnerIds.length) return [];
  const start = mine.startedAt.getTime();
  const rows = await db
    .select()
    .from(workouts)
    .where(
      and(
        inArray(workouts.userId, partnerIds),
        eq(workouts.partnerUserId, mine.userId),
        isNull(workouts.deletedAt),
        isNotNull(workouts.finishedAt),
        gte(workouts.startedAt, new Date(start - PARTNER_SESSION_WINDOW_MS)),
        lte(workouts.startedAt, new Date(start + PARTNER_SESSION_WINDOW_MS)),
      ),
    );
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const taken = new Set((await linkedSessions(db).where(and(stillLinked, or(inArray(wa.id, ids), inArray(wb.id, ids))))).flatMap((s) => [s.a.id, s.b.id]));
  const gap = (w: WorkoutRow) => Math.abs(w.startedAt.getTime() - start);
  return rows.filter((r) => !taken.has(r.id)).sort((a, b) => gap(a) - gap(b));
}

/** "Total lifted" over these workouts. */
async function totalLifted(db: AnyDb, workoutIds: string[]): Promise<number> {
  const sets = await db
    .select({ setType: workoutSets.setType, weightKg: workoutSets.weightKg, reps: workoutSets.reps, completedAt: workoutSets.completedAt })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
    .where(and(inArray(workoutExercises.workoutId, workoutIds), isNull(workoutExercises.deletedAt), isNull(workoutSets.deletedAt)));
  return workoutVolume(sets);
}

/**
 * After a sync push: link the user's finished, tagged workouts with the partner's workout of the
 * same session, if that one is here already. The first to finish then gets one push about it.
 */
export async function linkWorkouts(db: AnyDb, push: Push, me: Partner, workoutIds: string[], now = new Date()): Promise<void> {
  const partners = new Set((await loadPartners(db, me.userId)).map((p) => p.userId));
  if (!partners.size) return;
  const mine = await db
    .select()
    .from(workouts)
    .where(and(inArray(workouts.id, workoutIds), eq(workouts.userId, me.userId), isNull(workouts.deletedAt), isNotNull(workouts.finishedAt), inArray(workouts.partnerUserId, [...partners])));
  for (const w of mine) {
    if (await linkedWorkout(db, w.id)) continue;
    const [theirs] = await matchingWorkouts(db, w, [w.partnerUserId!]);
    if (!theirs) continue;
    const [a, b] = w.userId < theirs.userId ? [w, theirs] : [theirs, w];
    const claimed = await db.transaction(async (tx) => {
      // Rows left from an earlier partner tag; neither workout is linked any more (checked above).
      const pair = [a.id, b.id];
      await tx.delete(partnerSessions).where(
        and(
          or(inArray(partnerSessions.workoutAId, pair), inArray(partnerSessions.workoutBId, pair)),
          // Not the row the partner's phone may have written this very moment.
          or(ne(partnerSessions.workoutAId, a.id), ne(partnerSessions.workoutBId, b.id)),
        ),
      );
      return tx.insert(partnerSessions).values({ workoutAId: a.id, workoutBId: b.id }).onConflictDoNothing().returning({ id: partnerSessions.id });
    });
    if (!claimed.length || now.getTime() - theirs.startedAt.getTime() > PUSH_MAX_AGE_MS) continue;
    const kg = await totalLifted(db, [a.id, b.id]);
    if (Math.round(kg) <= 0) continue;
    // In the background, like every push: a slow push service never delays the sync.
    void push
      .notify(theirs.userId, "friends", { title: `You and ${me.name} lifted ${formatTogether(kg)} together`, body: "Tap to see your workout", url: `/workouts/${theirs.id}`, tag: "partner-session" })
      .catch((err: unknown) => console.warn("push failed", err));
  }
}

/** Working sets from the user's latest finished workout with each exercise, optionally of one variant (none counts as heavy). */
export async function lastSets(db: AnyDb, userId: string, exerciseIds: string[], variant?: Variant) {
  const working = and(ne(workoutSets.setType, "warmup"), isNotNull(workoutSets.completedAt), isNull(workoutSets.deletedAt));
  const latest = await db
    .selectDistinctOn([workoutExercises.exerciseId], { id: workoutExercises.id, exerciseId: workoutExercises.exerciseId, trackingType: exercises.trackingType })
    .from(workoutExercises)
    .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(
      and(
        eq(workoutExercises.userId, userId),
        eq(workouts.userId, userId),
        inArray(workoutExercises.exerciseId, exerciseIds),
        isNull(workoutExercises.deletedAt),
        isNull(workouts.deletedAt),
        isNotNull(workouts.finishedAt),
        variant === "light" ? eq(workouts.variant, "light") : variant === "heavy" ? or(eq(workouts.variant, "heavy"), isNull(workouts.variant)) : undefined,
        exists(db.select({ one: sql`1` }).from(workoutSets).where(and(eq(workoutSets.workoutExerciseId, workoutExercises.id), working))),
      ),
    )
    .orderBy(workoutExercises.exerciseId, desc(workouts.startedAt), desc(workoutExercises.position));
  if (!latest.length) return [];
  const [sets, prefs] = await Promise.all([
    db.select().from(workoutSets).where(and(inArray(workoutSets.workoutExerciseId, latest.map((l) => l.id)), working)).orderBy(asc(workoutSets.position)),
    // Their own "Log as", so a plank they log by time reads as time. Newest row wins.
    db
      .select()
      .from(exercisePrefs)
      .where(and(eq(exercisePrefs.userId, userId), isNull(exercisePrefs.deletedAt), inArray(exercisePrefs.exerciseId, exerciseIds)))
      .orderBy(asc(exercisePrefs.updatedAt)),
  ]);
  const overrides = new Map(prefs.map((p) => [p.exerciseId, p.trackingType]));
  return latest.map((l) => ({
    exerciseId: l.exerciseId,
    tracking: effectiveTracking({ id: l.exerciseId, trackingType: l.trackingType }, overrides),
    sets: sets.filter((s) => s.workoutExerciseId === l.id),
  }));
}

export function createPartnerRoutes(db: AnyDb) {
  const app = new Hono<Vars>();

  /** The partner's half of a session (their total lifted), or a partner who tagged the user at the same time. */
  app.get("/session", async (c) => {
    const me = c.get("userId");
    const id = c.req.query("workoutId") ?? "";
    const nothing = { linked: null, suggestion: null };
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Invalid workout" }, 400);
    const [w] = await db.select().from(workouts).where(and(eq(workouts.id, id), eq(workouts.userId, me), isNull(workouts.deletedAt), isNotNull(workouts.finishedAt)));
    // Not synced yet is normal right after finishing.
    if (!w) return c.json(nothing);
    const partners = await loadPartners(db, me);
    if (w.partnerUserId) {
      const partner = partners.find((p) => p.userId === w.partnerUserId);
      const theirs = partner ? await linkedWorkout(db, w.id) : null;
      if (!partner || !theirs) return c.json(nothing);
      return c.json(partnerSessionResponseSchema.parse({ linked: { ...partner, volumeKg: await totalLifted(db, [theirs.id]) }, suggestion: null }));
    }
    const [match] = await matchingWorkouts(db, w, partners.map((p) => p.userId));
    return c.json(partnerSessionResponseSchema.parse({ linked: null, suggestion: partners.find((p) => p.userId === match?.userId) ?? null }));
  });

  /** A partner's sets from last time, for the exercises in the user's workout. */
  app.get("/:userId/last-sets", async (c) => {
    const query = lastSetsQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid exercises" }, 400);
    const partnerId = c.req.param("userId");
    if (!(await loadPartners(db, c.get("userId"))).some((p) => p.userId === partnerId)) return c.json({ error: "You aren't training partners" }, 403);
    // The schema strips everything but the set itself (no RPE, no times).
    return c.json(lastSetsResponseSchema.parse({ exercises: await lastSets(db, partnerId, query.data.exercises, query.data.variant) }));
  });

  return app;
}
