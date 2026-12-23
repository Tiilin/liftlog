import { schema } from "@liftlog/db";
import {
  effectiveTracking,
  formatTogether,
  lastSetsQuerySchema,
  lastSetsResponseSchema,
  PARTNER_SESSION_WINDOW_MS,
  partnerInviteAnswerSchema,
  partnerInviteDetailSchema,
  partnerPrefill,
  partnerSessionResponseSchema,
  partnerSetValues,
  workoutVolume,
  type Partner,
  type PartnerInvite,
  type PartnerInviteAnswer,
  type PartnerInviteDetail,
  type Variant,
} from "@liftlog/shared";
import { and, asc, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { noPush, type Push } from "./push";
import { displayName, sharedWith } from "./routine-shares";

/**
 * Training together (issues #82 and #116, SPEC: Friends → Training together). Two friends see each
 * other's sets and total lifted from workouts they did together, never from others. Every read here
 * checks that they are friends right now. "Partner" is the friend tagged on a workout.
 */

const { exercisePrefs, exercises, friendships, partnerLoggedWorkouts, partnerSessions, profiles, routines, user, workouts, workoutExercises, workoutSets } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };
type WorkoutRow = typeof workouts.$inferSelect;

/** A linked session tagged long after the fact (e.g. an old workout edited) isn't news: no push. */
const PUSH_MAX_AGE_MS = 24 * 3600_000;

/** The user's friends (accepted), by name. */
export async function loadFriends(db: AnyDb, me: string): Promise<Partner[]> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(friendships)
    .innerJoin(user, and(ne(user.id, me), or(eq(user.id, friendships.requesterId), eq(user.id, friendships.addresseeId))))
    .where(and(isNotNull(friendships.acceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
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

/** Number of linked workouts per friend. */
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
  const friends = new Set((await loadFriends(db, me.userId)).map((f) => f.userId));
  if (!friends.size) return;
  const mine = await db
    .select()
    .from(workouts)
    .where(and(inArray(workouts.id, workoutIds), eq(workouts.userId, me.userId), isNull(workouts.deletedAt), isNotNull(workouts.finishedAt), inArray(workouts.partnerUserId, [...friends])));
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
      // Both have it in their history now, so there is nothing left to ask.
      await tx.update(partnerLoggedWorkouts).set({ answer: "mine" satisfies PartnerInviteAnswer }).where(and(inArray(partnerLoggedWorkouts.workoutId, pair), isNull(partnerLoggedWorkouts.answer)));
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

/** The user's own "Log as" per exercise, so a plank they log by time reads as time. Newest row wins. */
async function trackingOverrides(db: AnyDb, userId: string, exerciseIds: string[]) {
  const prefs = await db
    .select()
    .from(exercisePrefs)
    .where(and(eq(exercisePrefs.userId, userId), isNull(exercisePrefs.deletedAt), inArray(exercisePrefs.exerciseId, exerciseIds)))
    .orderBy(asc(exercisePrefs.updatedAt));
  return new Map(prefs.map((p) => [p.exerciseId, p.trackingType]));
}

/** Workouts of these ids where at least one set was completed. */
async function withSets(db: AnyDb, workoutIds: string[]): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ id: workoutExercises.workoutId })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
    .where(and(inArray(workoutExercises.workoutId, workoutIds), isNull(workoutExercises.deletedAt), isNull(workoutSets.deletedAt), isNotNull(workoutSets.completedAt)));
  return new Set(rows.map((r) => r.id));
}

/**
 * After a complete sync push: friends tagged on finished workouts are asked whether to add the
 * workout to their own history (issue #116), with one push. The row in `partner_logged_workouts` is
 * the question; it is asked once per workout and friend, and nothing is written to their account.
 * Workouts already linked with the friend's own need no question.
 */
export async function askPartners(db: AnyDb, push: Push, me: Partner, now = new Date()): Promise<void> {
  const asked = db
    .select({ one: sql`1` })
    .from(partnerLoggedWorkouts)
    .where(and(eq(partnerLoggedWorkouts.workoutId, workouts.id), eq(partnerLoggedWorkouts.partnerId, workouts.partnerUserId)));
  const tagged = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.userId, me.userId), isNotNull(workouts.partnerUserId), isNotNull(workouts.finishedAt), isNull(workouts.deletedAt), notExists(asked)));
  if (!tagged.length) return;
  const friends = new Set((await loadFriends(db, me.userId)).map((f) => f.userId));
  const logged = await withSets(db, tagged.map((w) => w.id));
  for (const w of tagged) {
    const friendId = w.partnerUserId!;
    // Not a friend (any more): nobody to ask. The tag may even be a stale id.
    if (!friends.has(friendId) || !logged.has(w.id)) continue;
    const question = { partnerId: friendId, partnerWorkoutId: null, conflictWorkoutId: null, askedAt: now, answer: (await linkedWorkout(db, w.id)) ? ("mine" satisfies PartnerInviteAnswer) : null };
    const claimed = await db
      .insert(partnerLoggedWorkouts)
      .values({ workoutId: w.id, ...question })
      // The user tagged someone else first: ask the new friend instead.
      .onConflictDoUpdate({ target: partnerLoggedWorkouts.workoutId, set: question, setWhere: ne(partnerLoggedWorkouts.partnerId, friendId) })
      .returning({ id: partnerLoggedWorkouts.workoutId });
    if (!claimed.length || question.answer || now.getTime() - w.startedAt.getTime() > PUSH_MAX_AGE_MS) continue;
    // They're logging it themselves right now: the two are linked when they finish, so don't disturb.
    const [busy] = await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.userId, friendId), eq(workouts.partnerUserId, me.userId), isNull(workouts.finishedAt), isNull(workouts.deletedAt), gte(workouts.startedAt, new Date(w.startedAt.getTime() - PARTNER_SESSION_WINDOW_MS))))
      .limit(1);
    if (busy) continue;
    const own = await ownWorkoutAt(db, friendId, w);
    void push
      .notify(friendId, "friends", {
        title: `${me.name} logged your workout together`,
        ...(own ? { body: "You have one of your own from that time. Tap to choose which to keep.", url: "/friends" } : { body: "Tap to check your sets and add it to your history.", url: `/friends/workouts/${w.id}` }),
        tag: "partner-invite",
      })
      .catch((err: unknown) => console.warn("push failed", err));
  }
}

/** The user's own finished workout that overlaps `w` in time, closest start first. A day back covers any real workout. */
async function ownWorkoutAt(db: AnyDb, userId: string, w: WorkoutRow): Promise<WorkoutRow | null> {
  const start = w.startedAt.getTime();
  const rows = await db
    .select()
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, userId),
        isNull(workouts.deletedAt),
        gt(workouts.finishedAt, w.startedAt),
        gte(workouts.startedAt, new Date(start - PUSH_MAX_AGE_MS)),
        lt(workouts.startedAt, w.finishedAt!),
      ),
    );
  const gap = (x: WorkoutRow) => Math.abs(x.startedAt.getTime() - start);
  return rows.sort((a, b) => gap(a) - gap(b))[0] ?? null;
}

/**
 * The workout as suggested to `friendId`: same exercises and completed sets, with the numbers
 * entered for them. Where nothing was entered, the same prefill as in the app (`partnerPrefill()`).
 */
async function suggestedExercises(db: AnyDb, w: WorkoutRow, friendId: string): Promise<PartnerInviteDetail["exercises"]> {
  const wes = await db
    .select({ we: workoutExercises, name: exercises.name, trackingType: exercises.trackingType })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(and(eq(workoutExercises.workoutId, w.id), isNull(workoutExercises.deletedAt)))
    .orderBy(asc(workoutExercises.position));
  if (!wes.length) return [];
  const ids = [...new Set(wes.map((x) => x.we.exerciseId))];
  const [sets, overrides, last] = await Promise.all([
    db
      .select()
      .from(workoutSets)
      .where(and(inArray(workoutSets.workoutExerciseId, wes.map((x) => x.we.id)), isNull(workoutSets.deletedAt), isNotNull(workoutSets.completedAt)))
      .orderBy(asc(workoutSets.position)),
    // How the user logged each exercise decides which fields are the friend's own.
    trackingOverrides(db, w.userId, ids),
    lastSetsTogether(db, friendId, w.userId, ids, { variant: w.variant ?? undefined, before: w.startedAt }),
  ]);
  return wes
    .map(({ we, name, trackingType }) => {
      const tracking = effectiveTracking({ id: we.exerciseId, trackingType }, overrides);
      const mine = sets.filter((s) => s.workoutExerciseId === we.id);
      const prefill = partnerPrefill(mine, last.find((l) => l.exerciseId === we.exerciseId)?.sets);
      return {
        exerciseId: we.exerciseId,
        name,
        tracking,
        supersetGroup: we.supersetGroup,
        sets: mine.flatMap((s) => {
          const fill = prefill.get(s.id)!;
          const values = partnerSetValues({ ...s, partnerWeightKg: s.partnerWeightKg ?? fill.partnerWeightKg, partnerReps: s.partnerReps ?? fill.partnerReps }, tracking);
          return values ? [{ ...values, setType: s.setType, completedAt: s.completedAt!.toISOString() }] : [];
        }),
      };
    })
    .filter((e) => e.sets.length);
}

/** Unanswered questions to the user from people who are friends right now, newest workout first. */
async function openInvites(db: AnyDb, me: string, workoutId?: string): Promise<{ from: Partner; w: WorkoutRow }[]> {
  const rows = await db
    .select({ w: workouts })
    .from(partnerLoggedWorkouts)
    .innerJoin(workouts, eq(workouts.id, partnerLoggedWorkouts.workoutId))
    .where(
      and(
        eq(partnerLoggedWorkouts.partnerId, me),
        isNotNull(partnerLoggedWorkouts.askedAt),
        isNull(partnerLoggedWorkouts.answer),
        // Before issue #116 the server created the workout itself; those need no answer.
        isNull(partnerLoggedWorkouts.partnerWorkoutId),
        // The friend may have deleted the workout or changed the tag since.
        eq(workouts.partnerUserId, me),
        isNotNull(workouts.finishedAt),
        isNull(workouts.deletedAt),
        workoutId ? eq(workouts.id, workoutId) : undefined,
      ),
    )
    .orderBy(desc(workouts.startedAt));
  if (!rows.length) return [];
  const friends = new Map((await loadFriends(db, me)).map((f) => [f.userId, f]));
  return rows.flatMap(({ w }) => (friends.has(w.userId) ? [{ from: friends.get(w.userId)!, w }] : []));
}

/** How many questions are waiting, for the tab dot. */
export const countInvites = async (db: AnyDb, me: string): Promise<number> => (await openInvites(db, me)).length;

/** The open questions, for the Friends page. */
export async function loadInvites(db: AnyDb, me: string): Promise<PartnerInvite[]> {
  return Promise.all((await openInvites(db, me)).map((x) => inviteDetail(db, me, x)));
}

const countSets = async (db: AnyDb, workoutId: string) => {
  const [n] = await db
    .select({ exercises: sql<number>`count(distinct ${workoutExercises.id})::int`, sets: sql<number>`count(*)::int` })
    .from(workoutSets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, workoutSets.workoutExerciseId))
    .where(and(eq(workoutExercises.workoutId, workoutId), isNull(workoutExercises.deletedAt), isNull(workoutSets.deletedAt), isNotNull(workoutSets.completedAt)));
  return n!;
};

async function inviteDetail(db: AnyDb, me: string, { from, w }: { from: Partner; w: WorkoutRow }): Promise<PartnerInviteDetail> {
  const suggested = await suggestedExercises(db, w, me);
  const own = await ownWorkoutAt(db, me, w);
  // Only a routine the user can open: their own, or one shared with them.
  const [routine] = w.routineId
    ? await db
        .select({ id: routines.id })
        .from(routines)
        .where(and(eq(routines.id, w.routineId), or(eq(routines.userId, me), sharedWith(me, routines.id, routines.userId))))
    : [];
  return {
    id: w.id,
    fromName: from.name,
    from,
    startedAt: w.startedAt.toISOString(),
    finishedAt: w.finishedAt!.toISOString(),
    variant: w.variant,
    routineId: routine?.id ?? null,
    theirs: { exercises: suggested.length, sets: suggested.reduce((n, e) => n + e.sets.length, 0) },
    mine: own ? await countSets(db, own.id) : null,
    exercises: suggested,
  };
}

/**
 * The user's answer. False when the question isn't open (any more). The app saves the friend's
 * version itself, like any workout; here the question is closed and the user's own workout is
 * replaced ("theirs") or, when they keep it, tagged as the one they did together.
 */
async function answerInvite(db: AnyDb, me: Partner, id: string, keep: PartnerInviteAnswer, now = new Date()): Promise<boolean> {
  const [open] = await openInvites(db, me.userId, id);
  if (!open) return false;
  const own = await ownWorkoutAt(db, me.userId, open.w);
  const done = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(partnerLoggedWorkouts)
      .set({ answer: keep })
      .where(and(eq(partnerLoggedWorkouts.workoutId, id), eq(partnerLoggedWorkouts.partnerId, me.userId), isNull(partnerLoggedWorkouts.answer)))
      .returning({ id: partnerLoggedWorkouts.workoutId });
    if (!claimed.length) return false;
    if (own && keep === "theirs") await deleteWorkout(tx, me.userId, own.id, now);
    if (own && keep === "mine" && !own.partnerUserId) {
      await tx.update(workouts).set({ partnerUserId: open.from.userId, partnerName: open.from.name, updatedAt: now, syncedAt: sql`clock_timestamp()` }).where(eq(workouts.id, own.id));
    }
    return true;
  });
  // They're looking at it, so no push.
  if (done && own && keep === "mine") await linkWorkouts(db, noPush, me, [own.id], now);
  return done;
}

/** Soft delete, like the app does it, so it reaches the user's devices. */
async function deleteWorkout(tx: AnyDb, userId: string, id: string, now: Date) {
  const gone = { deletedAt: now, updatedAt: now, syncedAt: sql`clock_timestamp()` };
  const wes = await tx.update(workoutExercises).set(gone).where(and(eq(workoutExercises.workoutId, id), eq(workoutExercises.userId, userId), isNull(workoutExercises.deletedAt))).returning({ id: workoutExercises.id });
  if (wes.length) await tx.update(workoutSets).set(gone).where(and(inArray(workoutSets.workoutExerciseId, wes.map((x) => x.id)), eq(workoutSets.userId, userId), isNull(workoutSets.deletedAt)));
  await tx.update(workouts).set(gone).where(and(eq(workouts.id, id), eq(workouts.userId, userId)));
}

/**
 * Who each of these workouts was done with, for friends of the owner: `viewer` reads "you", anyone
 * else their name. Only linked workouts, where both have it in their history, and never someone who
 * has turned off sharing with friends.
 */
export async function trainedWith(db: AnyDb, workoutIds: string[], viewer: string): Promise<Map<string, string>> {
  if (!workoutIds.length) return new Map();
  const sessions = await linkedSessions(db).where(and(stillLinked, or(inArray(wa.id, workoutIds), inArray(wb.id, workoutIds))));
  const pairs = sessions.flatMap(({ a, b }) => [[a.id, b.userId], [b.id, a.userId]] as const).filter(([id]) => workoutIds.includes(id));
  if (!pairs.length) return new Map();
  const people = await db
    .select({ id: user.id, name: user.name, email: user.email, shareProfile: profiles.shareProfile })
    .from(user)
    .leftJoin(profiles, eq(profiles.userId, user.id))
    .where(inArray(user.id, pairs.map(([, other]) => other)));
  const names = new Map(people.filter((p) => p.shareProfile !== false).map((p) => [p.id, displayName(p.name, p.email)]));
  names.set(viewer, "you");
  return new Map(pairs.flatMap(([id, other]) => (names.has(other) ? [[id, names.get(other)!] as const] : [])));
}

/** Working sets from `userId`'s latest workout done together with `withId`, per exercise; optionally of one variant (none counts as heavy). */
async function lastSetsTogether(db: AnyDb, userId: string, withId: string, exerciseIds: string[], { variant, before }: { variant?: Variant; before?: Date } = {}) {
  const sessions = await linkedSessions(db).where(and(stillLinked, or(and(eq(wa.userId, userId), eq(wb.userId, withId)), and(eq(wb.userId, userId), eq(wa.userId, withId)))));
  const together = sessions.map(({ a, b }) => (a.userId === userId ? a.id : b.id));
  if (!together.length) return [];
  const working = and(ne(workoutSets.setType, "warmup"), isNotNull(workoutSets.completedAt), isNull(workoutSets.deletedAt));
  const latest = await db
    .selectDistinctOn([workoutExercises.exerciseId], { id: workoutExercises.id, exerciseId: workoutExercises.exerciseId, trackingType: exercises.trackingType })
    .from(workoutExercises)
    .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(
      and(
        inArray(workouts.id, together),
        inArray(workoutExercises.exerciseId, exerciseIds),
        isNull(workoutExercises.deletedAt),
        isNotNull(workouts.finishedAt),
        before ? lt(workouts.startedAt, before) : undefined,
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

  /** The partner's half of a session (their total lifted), or a friend who tagged the user at the same time. */
  app.get("/session", async (c) => {
    const me = c.get("userId");
    const id = c.req.query("workoutId") ?? "";
    const nothing = { linked: null, suggestion: null };
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Invalid workout" }, 400);
    const [w] = await db.select().from(workouts).where(and(eq(workouts.id, id), eq(workouts.userId, me), isNull(workouts.deletedAt), isNotNull(workouts.finishedAt)));
    // Not synced yet is normal right after finishing.
    if (!w) return c.json(nothing);
    const partners = await loadFriends(db, me);
    // The friend entered the user's sets too: there is a choice to make. A tag alone is just the suggestion below.
    for (const x of await openInvites(db, me)) {
      if (x.w.logForPartner && (await ownWorkoutAt(db, me, x.w))?.id === id) return c.json(partnerSessionResponseSchema.parse({ ...nothing, conflictWith: x.from.name }));
    }
    if (w.partnerUserId) {
      const partner = partners.find((p) => p.userId === w.partnerUserId);
      const theirs = partner ? await linkedWorkout(db, w.id) : null;
      if (!partner || !theirs) return c.json(nothing);
      return c.json(partnerSessionResponseSchema.parse({ linked: { ...partner, volumeKg: await totalLifted(db, [theirs.id]) }, suggestion: null }));
    }
    const [match] = await matchingWorkouts(db, w, partners.map((p) => p.userId));
    return c.json(partnerSessionResponseSchema.parse({ linked: null, suggestion: partners.find((p) => p.userId === match?.userId) ?? null }));
  });

  /** The workout a friend tagged the user on, to check before saving it. */
  app.get("/invites/:workoutId", async (c) => {
    const id = c.req.param("workoutId");
    if (!z.uuid().safeParse(id).success) return c.json({ error: "Invalid workout" }, 400);
    const [open] = await openInvites(db, c.get("userId"), id);
    return open ? c.json(partnerInviteDetailSchema.parse(await inviteDetail(db, c.get("userId"), open))) : c.json({ error: "Already answered" }, 404);
  });

  app.post("/invites/:workoutId", async (c) => {
    if (!z.uuid().safeParse(c.req.param("workoutId")).success) return c.json({ error: "Invalid workout" }, 400);
    const body = partnerInviteAnswerSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid answer" }, 400);
    const me = { userId: c.get("userId"), name: displayName(c.get("name"), c.get("email")) };
    const done = await answerInvite(db, me, c.req.param("workoutId"), body.data.keep);
    return done ? c.json({ ok: true }) : c.json({ error: "Already answered" }, 404);
  });

  /** A friend's sets from the last workout together, for the exercises in the user's workout. */
  app.get("/:userId/last-sets", async (c) => {
    const query = lastSetsQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid exercises" }, 400);
    const partnerId = c.req.param("userId");
    if (!(await loadFriends(db, c.get("userId"))).some((p) => p.userId === partnerId)) return c.json({ error: "You aren't friends" }, 403);
    // The schema strips everything but the set itself (no RPE, no times).
    return c.json(lastSetsResponseSchema.parse({ exercises: await lastSetsTogether(db, partnerId, c.get("userId"), query.data.exercises, { variant: query.data.variant }) }));
  });

  return app;
}
