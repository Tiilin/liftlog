import { schema } from "@liftlog/db";
import {
  buildWorkoutRows,
  effectiveTracking,
  formatTogether,
  isPartnerConflict,
  lastSetsQuerySchema,
  lastSetsResponseSchema,
  PARTNER_SESSION_WINDOW_MS,
  partnerConflictAnswerSchema,
  partnerSessionResponseSchema,
  partnerSetValues,
  workoutVolume,
  type Partner,
  type PartnerConflict,
  type PartnerConflictAnswer,
  type TrainingPartner,
  type Variant,
} from "@liftlog/shared";
import { and, asc, desc, eq, exists, gte, inArray, isNotNull, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { noPush, type Push } from "./push";
import { displayName, sharedWith } from "./routine-shares";
import { toDbRow } from "./rows";

/**
 * Training partners (issue #82, SPEC: Friends → Training partners). Partners see each other's last
 * sets and total lifted; every read here checks that the partnership is open right now.
 */

const { exercisePrefs, exercises, friendships, partnerLoggedWorkouts, partnerSessions, routines, user, workouts, workoutExercises, workoutSets } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };
type WorkoutRow = typeof workouts.$inferSelect;

/** A linked session tagged long after the fact (e.g. an old workout edited) isn't news: no push. */
const PUSH_MAX_AGE_MS = 24 * 3600_000;

/** The user's training partners (both agreed, still friends), by name, and whether each lets the user log for them. */
export async function loadPartners(db: AnyDb, me: string): Promise<Required<TrainingPartner>[]> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, requesterId: friendships.requesterId, requesterMayLogAt: friendships.requesterMayLogAt, addresseeMayLogAt: friendships.addresseeMayLogAt })
    .from(friendships)
    .innerJoin(user, and(ne(user.id, me), or(eq(user.id, friendships.requesterId), eq(user.id, friendships.addresseeId))))
    .where(and(isNotNull(friendships.acceptedAt), isNotNull(friendships.partnerAcceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
  return rows.map((r) => ({ userId: r.id, name: displayName(r.name, r.email), canLog: (r.requesterId === me ? r.requesterMayLogAt : r.addresseeMayLogAt) !== null })).sort((a, b) => a.name.localeCompare(b.name));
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
    // The partner is being asked which workout to keep; that push is enough.
    const [asked] = await db.select({ id: partnerLoggedWorkouts.workoutId }).from(partnerLoggedWorkouts).where(and(eq(partnerLoggedWorkouts.workoutId, w.id), isNotNull(partnerLoggedWorkouts.askedAt)));
    if (asked) continue;
    const kg = await totalLifted(db, [a.id, b.id]);
    if (Math.round(kg) <= 0) continue;
    // In the background, like every push: a slow push service never delays the sync.
    void push
      .notify(theirs.userId, "friends", { title: `You and ${me.name} lifted ${formatTogether(kg)} together`, body: "Tap to see your workout", url: `/workouts/${theirs.id}`, tag: "partner-session" })
      .catch((err: unknown) => console.warn("push failed", err));
  }
}

/** The user's own "Log as" per exercise, so a plank they log by time reads as time. Newest row wins. */
async function trackingOverrides(db: AnyDb, userId: string, exerciseIds: string[]) {
  const prefs = await db
    .select()
    .from(exercisePrefs)
    .where(and(eq(exercisePrefs.userId, userId), isNull(exercisePrefs.deletedAt), inArray(exercisePrefs.exerciseId, exerciseIds)))
    .orderBy(asc(exercisePrefs.updatedAt));
  return new Map(prefs.map((p) => [p.exerciseId, p.trackingType]));
}

type LoggedExercises = Parameters<typeof buildWorkoutRows>[0]["exercises"];

/**
 * After a complete sync push: workouts where the user logged their partner's sets too (issue #111)
 * become a workout of the partner's own, linked with the user's. The only place the server writes
 * to someone else's account unasked, so the partner's permission is checked here, at that moment.
 * Each workout is dealt with once: later edits don't follow, and without permission nothing is saved
 * up. When the partner has a workout of their own from the same time, nothing is written until they
 * have chosen (`answerConflict`).
 */
export async function createPartnerWorkouts(db: AnyDb, push: Push, me: Partner, now = new Date()): Promise<void> {
  const handled = db.select({ one: sql`1` }).from(partnerLoggedWorkouts).where(eq(partnerLoggedWorkouts.workoutId, workouts.id));
  const pending = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.userId, me.userId), eq(workouts.logForPartner, true), isNotNull(workouts.partnerUserId), isNotNull(workouts.finishedAt), isNull(workouts.deletedAt), notExists(handled)));
  if (!pending.length) return;
  const partners = await loadPartners(db, me.userId);
  for (const w of pending) {
    const partner = partners.find((p) => p.userId === w.partnerUserId);
    // Not (or no longer) a partner: nothing to do, now or later. The tag may even be a stale id.
    if (!partner) continue;
    const done = await db.transaction((tx) => createPartnerWorkout(tx, me, w, partner, now));
    if (!done || now.getTime() - w.startedAt.getTime() > PUSH_MAX_AGE_MS) continue;
    const text = done.asked
      ? { body: "You have one of your own from that time. Tap to choose which to keep.", url: "/friends", tag: "partner-conflict" }
      : { body: "It's in your history. Tap to see it.", url: `/workouts/${done.id}`, tag: "partner-session" };
    void push.notify(partner.userId, "friends", { title: `${me.name} logged your workout together`, ...text }).catch((err: unknown) => console.warn("push failed", err));
  }
}

/** Claims the job, then writes the partner's workout or opens the question. Null when there is nothing to do. */
async function createPartnerWorkout(tx: AnyDb, me: Partner, w: WorkoutRow, partner: Required<TrainingPartner>, now: Date): Promise<{ asked: true } | { asked: false; id: string } | null> {
  const claimed = await tx.insert(partnerLoggedWorkouts).values({ workoutId: w.id, partnerId: partner.userId }).onConflictDoNothing().returning({ id: partnerLoggedWorkouts.workoutId });
  if (!claimed.length || !partner.canLog) return null;
  const logged = await loggedForPartner(tx, w);
  if (!logged.length) return null;
  const [own] = (await finishedAround(tx, partner.userId, w)).filter((o) => isPartnerConflict(o, w));
  if (own) {
    await tx.update(partnerLoggedWorkouts).set({ conflictWorkoutId: own.id, askedAt: now }).where(eq(partnerLoggedWorkouts.workoutId, w.id));
    return { asked: true };
  }
  return { asked: false, id: await insertPartnerWorkout(tx, me, w, partner.userId, logged, now) };
}

/** The user's finished workouts that may touch `w` in time, closest start first. A day back covers any real workout. */
async function finishedAround(db: AnyDb, userId: string, w: WorkoutRow): Promise<WorkoutRow[]> {
  const start = w.startedAt.getTime();
  const rows = await db
    .select()
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, userId),
        isNull(workouts.deletedAt),
        isNotNull(workouts.finishedAt),
        gte(workouts.startedAt, new Date(start - PUSH_MAX_AGE_MS)),
        lte(workouts.startedAt, new Date(Math.max(w.finishedAt!.getTime(), start + PARTNER_SESSION_WINDOW_MS))),
      ),
    );
  const gap = (x: WorkoutRow) => Math.abs(x.startedAt.getTime() - start);
  return rows.sort((a, b) => gap(a) - gap(b));
}

/** What the owner of `w` entered for their partner. */
async function loggedForPartner(db: AnyDb, w: WorkoutRow): Promise<LoggedExercises> {
  const wes = await db
    .select({ we: workoutExercises, trackingType: exercises.trackingType })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(and(eq(workoutExercises.workoutId, w.id), isNull(workoutExercises.deletedAt)))
    .orderBy(asc(workoutExercises.position));
  if (!wes.length) return [];
  const sets = await db
    .select()
    .from(workoutSets)
    .where(and(inArray(workoutSets.workoutExerciseId, wes.map((x) => x.we.id)), isNull(workoutSets.deletedAt), isNotNull(workoutSets.completedAt)))
    .orderBy(asc(workoutSets.position));
  // How the user logged each exercise decides which fields were entered for the partner.
  const overrides = await trackingOverrides(db, w.userId, wes.map((x) => x.we.exerciseId));
  return wes
    .map(({ we, trackingType }) => ({
      exerciseId: we.exerciseId,
      supersetGroup: we.supersetGroup,
      sets: sets
        .filter((s) => s.workoutExerciseId === we.id)
        .flatMap((s) => {
          const values = partnerSetValues(s, effectiveTracking({ id: we.exerciseId, trackingType }, overrides));
          return values ? [{ ...values, setType: s.setType, completedAt: s.completedAt!.toISOString() }] : [];
        }),
    }))
    .filter((e) => e.sets.length);
}

/** Writes the partner's workout and links it with `w`. Returns its id. */
async function insertPartnerWorkout(tx: AnyDb, from: Partner, w: WorkoutRow, partnerId: string, logged: LoggedExercises, now: Date): Promise<string> {
  // Only a routine the partner can open: their own, or one shared with them.
  const [routine] = w.routineId
    ? await tx
        .select({ id: routines.id })
        .from(routines)
        .where(and(eq(routines.id, w.routineId), or(eq(routines.userId, partnerId), sharedWith(partnerId, routines.id, routines.userId))))
    : [];
  const rows = buildWorkoutRows(
    { routineId: routine?.id ?? null, variant: w.variant, startedAt: w.startedAt.toISOString(), finishedAt: w.finishedAt!.toISOString(), exercises: logged },
    { userId: partnerId, now: now.toISOString(), newId: () => crypto.randomUUID() },
  );
  const stamped = (table: Parameters<typeof toDbRow>[0], row: object) => ({ ...toDbRow(table, row), syncedAt: sql`clock_timestamp()` });
  const theirs = rows.workout.id;
  await tx.insert(workouts).values({ ...stamped(workouts, rows.workout), partnerUserId: from.userId, partnerName: from.name } as never);
  await tx.insert(workoutExercises).values(rows.workoutExercises.map((r) => stamped(workoutExercises, r)) as never);
  await tx.insert(workoutSets).values(rows.workoutSets.map((r) => stamped(workoutSets, r)) as never);
  await tx.update(partnerLoggedWorkouts).set({ partnerWorkoutId: theirs }).where(eq(partnerLoggedWorkouts.workoutId, w.id));
  // Linked right away, so linkWorkouts() doesn't send a second push about the same session.
  await tx.delete(partnerSessions).where(or(eq(partnerSessions.workoutAId, w.id), eq(partnerSessions.workoutBId, w.id)));
  const [a, b] = from.userId < partnerId ? [w.id, theirs] : [theirs, w.id];
  await tx.insert(partnerSessions).values({ workoutAId: a, workoutBId: b });
  return theirs;
}

/**
 * After a sync push, the other order: the partner's version is already in the user's history and now
 * their own workout of the same session arrives. Opens the same question; both stay until it's answered.
 */
export async function askAboutOwnWorkouts(db: AnyDb, me: string, workoutIds: string[], now = new Date()): Promise<void> {
  const copy = alias(workouts, "partner_copy");
  const open = await db
    .select({ id: partnerLoggedWorkouts.workoutId, copyId: copy.id, w: workouts })
    .from(partnerLoggedWorkouts)
    .innerJoin(workouts, eq(workouts.id, partnerLoggedWorkouts.workoutId))
    .innerJoin(copy, and(eq(copy.id, partnerLoggedWorkouts.partnerWorkoutId), isNull(copy.deletedAt)))
    .where(and(eq(partnerLoggedWorkouts.partnerId, me), isNull(partnerLoggedWorkouts.askedAt)));
  if (!open.length) return;
  const mine = await db
    .select()
    .from(workouts)
    .where(and(inArray(workouts.id, workoutIds), eq(workouts.userId, me), isNull(workouts.deletedAt), isNotNull(workouts.finishedAt)));
  for (const { id, copyId, w } of open) {
    const own = mine.find((o) => o.id !== copyId && isPartnerConflict(o, w));
    if (own) await db.update(partnerLoggedWorkouts).set({ conflictWorkoutId: own.id, askedAt: now }).where(and(eq(partnerLoggedWorkouts.workoutId, id), isNull(partnerLoggedWorkouts.askedAt)));
  }
}

const countSets = async (db: AnyDb, workoutId: string) => {
  const [n] = await db
    .select({ exercises: sql<number>`count(distinct ${workoutExercises.id})::int`, sets: sql<number>`count(*)::int` })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
    .where(and(eq(workoutExercises.workoutId, workoutId), isNull(workoutExercises.deletedAt), isNull(workoutSets.deletedAt), isNotNull(workoutSets.completedAt)));
  return n!;
};

/** Open questions about which workout to keep, newest first. One that no longer has anything to choose between is left out. */
export async function loadConflicts(db: AnyDb, me: string): Promise<(PartnerConflict & { ownId: string | null; copyId: string | null; from: Partner; w: WorkoutRow })[]> {
  const rows = await db
    .select({ row: partnerLoggedWorkouts, w: workouts })
    .from(partnerLoggedWorkouts)
    .innerJoin(workouts, eq(workouts.id, partnerLoggedWorkouts.workoutId))
    .where(and(eq(partnerLoggedWorkouts.partnerId, me), isNotNull(partnerLoggedWorkouts.askedAt), isNull(partnerLoggedWorkouts.answer)))
    .orderBy(desc(workouts.startedAt));
  if (!rows.length) return [];
  const partners = await loadPartners(db, me);
  const out = [];
  for (const { row, w } of rows) {
    const from = partners.find((p) => p.userId === w.userId);
    if (!from) continue;
    const ids = [row.conflictWorkoutId, row.partnerWorkoutId].filter((id) => id !== null);
    const alive = new Set((await db.select({ id: workouts.id }).from(workouts).where(and(inArray(workouts.id, ids), eq(workouts.userId, me), isNull(workouts.deletedAt)))).map((x) => x.id));
    const ownId = row.conflictWorkoutId && alive.has(row.conflictWorkoutId) ? row.conflictWorkoutId : null;
    let theirs;
    if (row.partnerWorkoutId) {
      // Both are in the history; deleting either one by hand settles it.
      if (!ownId || !alive.has(row.partnerWorkoutId)) continue;
      theirs = await countSets(db, row.partnerWorkoutId);
    } else {
      const logged = w.deletedAt ? [] : await loggedForPartner(db, w);
      if (!logged.length) continue;
      theirs = { exercises: logged.length, sets: logged.reduce((n, e) => n + e.sets.length, 0) };
    }
    out.push({ id: w.id, fromName: from.name, startedAt: w.startedAt.toISOString(), mine: ownId ? await countSets(db, ownId) : null, theirs, ownId, copyId: row.partnerWorkoutId, from, w });
  }
  return out;
}

/** The user's choice. False when the question isn't open (any more). */
async function answerConflict(db: AnyDb, me: Partner, id: string, keep: PartnerConflictAnswer, now = new Date()): Promise<boolean> {
  const conflict = (await loadConflicts(db, me.userId)).find((x) => x.id === id);
  if (!conflict) return false;
  const { ownId, copyId, from, w } = conflict;
  const done = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(partnerLoggedWorkouts)
      .set({ answer: keep })
      .where(and(eq(partnerLoggedWorkouts.workoutId, id), eq(partnerLoggedWorkouts.partnerId, me.userId), isNull(partnerLoggedWorkouts.answer)))
      .returning({ id: partnerLoggedWorkouts.workoutId });
    if (!claimed.length) return false;
    if (keep !== "mine" && !copyId) await insertPartnerWorkout(tx, from, w, me.userId, await loggedForPartner(tx, w), now);
    if (keep === "mine" && copyId) await deleteWorkout(tx, me.userId, copyId, now);
    if (keep === "theirs" && ownId) await deleteWorkout(tx, me.userId, ownId, now);
    return true;
  });
  // The user's own workout may now be the one that belongs with the partner's. They're looking at it, so no push.
  if (done && keep === "mine" && ownId) await linkWorkouts(db, noPush, me, [ownId], now);
  return done;
}

/** Soft delete, like the app does it, so it reaches the user's devices. */
async function deleteWorkout(tx: AnyDb, userId: string, id: string, now: Date) {
  const gone = { deletedAt: now, updatedAt: now, syncedAt: sql`clock_timestamp()` };
  const wes = await tx.update(workoutExercises).set(gone).where(and(eq(workoutExercises.workoutId, id), eq(workoutExercises.userId, userId), isNull(workoutExercises.deletedAt))).returning({ id: workoutExercises.id });
  if (wes.length) await tx.update(workoutSets).set(gone).where(and(inArray(workoutSets.workoutExerciseId, wes.map((x) => x.id)), eq(workoutSets.userId, userId), isNull(workoutSets.deletedAt)));
  await tx.update(workouts).set(gone).where(and(eq(workouts.id, id), eq(workouts.userId, userId)));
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
  const [sets, overrides] = await Promise.all([
    db.select().from(workoutSets).where(and(inArray(workoutSets.workoutExerciseId, latest.map((l) => l.id)), working)).orderBy(asc(workoutSets.position)),
    trackingOverrides(db, userId, exerciseIds),
  ]);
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
    const conflict = (await loadConflicts(db, me)).find((x) => x.ownId === id || x.copyId === id);
    if (conflict) return c.json(partnerSessionResponseSchema.parse({ ...nothing, conflictWith: conflict.fromName }));
    if (w.partnerUserId) {
      const partner = partners.find((p) => p.userId === w.partnerUserId);
      const theirs = partner ? await linkedWorkout(db, w.id) : null;
      if (!partner || !theirs) return c.json(nothing);
      return c.json(partnerSessionResponseSchema.parse({ linked: { ...partner, volumeKg: await totalLifted(db, [theirs.id]) }, suggestion: null }));
    }
    const [match] = await matchingWorkouts(db, w, partners.map((p) => p.userId));
    return c.json(partnerSessionResponseSchema.parse({ linked: null, suggestion: partners.find((p) => p.userId === match?.userId) ?? null }));
  });

  /** Which workout to keep when both the user and a partner logged the same session. */
  app.post("/conflicts/:workoutId", async (c) => {
    const body = partnerConflictAnswerSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid answer" }, 400);
    const me = { userId: c.get("userId"), name: displayName(c.get("name"), c.get("email")) };
    const done = await answerConflict(db, me, c.req.param("workoutId"), body.data.keep);
    return done ? c.json({ ok: true }) : c.json({ error: "Already answered" }, 404);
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
