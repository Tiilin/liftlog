import { schema } from "@liftlog/db";
import {
  effectiveTracking,
  formatNames,
  formatTogether,
  isTaggedFriend,
  lastSetsQuerySchema,
  lastSetsResponseSchema,
  MAX_PARTNERS,
  PARTNER_SESSION_WINDOW_MS,
  partnerColumns,
  partnerInviteAnswerSchema,
  partnerInviteDetailSchema,
  partnerPrefill,
  partnerSessionResponseSchema,
  partnerSetValues,
  setAsPartner,
  workoutPartners,
  workoutVolume,
  type Partner,
  type PartnerInvite,
  type PartnerInviteAnswer,
  type PartnerInviteDetail,
  type TaggedPartner,
  type Variant,
} from "@liftlog/shared";
import { and, asc, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { noPush, type Push } from "./push";
import { displayName, sharedWith } from "./routine-shares";

/**
 * Training together (issues #82 and #116, SPEC: Friends → Training together). Two friends see each
 * other's sets and total lifted from workouts they did together, never from others. Every read here
 * checks that they are friends right now. "Partner" is a friend tagged on a workout; there can be
 * several (issue #132), and links and questions are per friend.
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

/** This friend is tagged on the workout, wherever the tag is stored (`workoutPartners()`). */
const tags = (w: { partnerUserId: SQLWrapper; morePartners: SQLWrapper }, friendId: string | SQLWrapper): SQL =>
  sql`(${w.partnerUserId} = ${friendId} or coalesce(${w.morePartners} @> jsonb_build_array(jsonb_build_object('userId', ${friendId}::text)), false))`;
/** The friends' ids on a workout row. */
const taggedIds = (w: WorkoutRow) => workoutPartners(w).filter(isTaggedFriend).map((p) => p.userId);

const wa = alias(workouts, "partner_workout_a");
const wb = alias(workouts, "partner_workout_b");
/** Both workouts still exist and tag each other. */
const stillLinked = and(isNull(wa.deletedAt), isNull(wb.deletedAt), tags(wa, wb.userId), tags(wb, wa.userId));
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

/** The friends' workouts linked to this one, at most one each. */
async function linkedWorkouts(db: AnyDb, workoutId: string): Promise<WorkoutRow[]> {
  const rows = await linkedSessions(db).where(and(stillLinked, or(eq(wa.id, workoutId), eq(wb.id, workoutId))));
  return rows.map((r) => (r.a.id === workoutId ? r.b : r.a));
}

/**
 * Finished workouts by `partnerIds` that tag `mine`'s owner, started within the window and aren't
 * linked to another workout of that owner. Closest start first.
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
        tags(workouts, mine.userId),
        isNull(workouts.deletedAt),
        isNotNull(workouts.finishedAt),
        gte(workouts.startedAt, new Date(start - PARTNER_SESSION_WINDOW_MS)),
        lte(workouts.startedAt, new Date(start + PARTNER_SESSION_WINDOW_MS)),
      ),
    );
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const sessions = await linkedSessions(db).where(and(stillLinked, or(and(inArray(wa.id, ids), eq(wb.userId, mine.userId)), and(inArray(wb.id, ids), eq(wa.userId, mine.userId)))));
  const taken = new Set(sessions.flatMap((s) => [s.a.id, s.b.id]));
  const gap = (w: WorkoutRow) => Math.abs(w.startedAt.getTime() - start);
  return rows.filter((r) => !taken.has(r.id)).sort((a, b) => gap(a) - gap(b));
}

/**
 * The others who have this workout in their history, seen from its owner: friends linked with it,
 * and whoever is linked with those friends' workouts. Two people who trained with the same friend
 * don't have to be friends themselves to count in the shared total.
 */
async function othersInSession(db: AnyDb, w: WorkoutRow): Promise<{ friend: Partner; workoutIds: string[]; names: string[] } | null> {
  const found = new Map<string, { id: string; name: string }>();
  const linked = async (from: WorkoutRow) => {
    const friends = new Map((await loadFriends(db, from.userId)).map((f) => [f.userId, f]));
    return (await linkedWorkouts(db, from.id)).flatMap((other) => (friends.has(other.userId) ? [{ w: other, friend: friends.get(other.userId)! }] : []));
  };
  const add = (x: { w: WorkoutRow; friend: Partner }) => {
    if (x.w.userId !== w.userId && !found.has(x.w.userId)) found.set(x.w.userId, { id: x.w.id, name: x.friend.name });
  };
  // In the order they are tagged.
  const order = taggedIds(w);
  const direct = (await linked(w)).sort((a, b) => order.indexOf(a.w.userId) - order.indexOf(b.w.userId));
  if (!direct.length) return null;
  direct.forEach(add);
  for (const x of direct) (await linked(x.w)).forEach(add);
  const all = [...found.values()];
  return { friend: direct[0]!.friend, workoutIds: all.map((x) => x.id), names: all.map((x) => x.name) };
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
 * After a sync push: link the user's finished, tagged workouts with the workouts of the same session
 * by the friends tagged on them, if those are here already. Whoever finished before then gets one
 * push about it per workout that joins, with the total of everyone who has it.
 */
export async function linkWorkouts(db: AnyDb, push: Push, me: Partner, workoutIds: string[], now = new Date()): Promise<void> {
  const mine = await db
    .select()
    .from(workouts)
    .where(and(inArray(workouts.id, workoutIds), eq(workouts.userId, me.userId), isNull(workouts.deletedAt), isNotNull(workouts.finishedAt), or(isNotNull(workouts.partnerUserId), isNotNull(workouts.morePartners))));
  if (!mine.length) return;
  const friends = new Set((await loadFriends(db, me.userId)).map((f) => f.userId));
  for (const w of mine) {
    const already = new Set((await linkedWorkouts(db, w.id)).map((x) => x.userId));
    const joined: WorkoutRow[] = [];
    for (const friendId of taggedIds(w)) {
      if (!friends.has(friendId) || already.has(friendId)) continue;
      const [theirs] = await matchingWorkouts(db, w, [friendId]);
      if (theirs && (await linkPair(db, w, theirs))) joined.push(theirs);
    }
    // After all of them are linked, so everyone reads the same total.
    for (const theirs of joined) {
      if (now.getTime() - theirs.startedAt.getTime() > PUSH_MAX_AGE_MS) continue;
      const others = await othersInSession(db, theirs);
      if (!others) continue;
      const kg = await totalLifted(db, [theirs.id, ...others.workoutIds]);
      if (Math.round(kg) <= 0) continue;
      // In the background, like every push: a slow push service never delays the sync.
      void push
        .notify(theirs.userId, "friends", { title: `${formatNames(["You", ...others.names])} lifted ${formatTogether(kg)} together`, body: "Tap to see your workout", url: `/workouts/${theirs.id}`, tag: "partner-session" })
        .catch((err: unknown) => console.warn("push failed", err));
    }
  }
}

/** Link two people's workouts. False when the other phone did it this very moment. */
async function linkPair(db: AnyDb, w: WorkoutRow, theirs: WorkoutRow): Promise<boolean> {
  const [a, b] = w.userId < theirs.userId ? [w, theirs] : [theirs, w];
  return db.transaction(async (tx) => {
    // Rows between the same two people left from an earlier tag; those workouts aren't linked any more (checked by the caller).
    const ownedBy = (userId: string) => tx.select({ id: workouts.id }).from(workouts).where(eq(workouts.userId, userId));
    await tx.delete(partnerSessions).where(
      or(
        and(eq(partnerSessions.workoutAId, a.id), ne(partnerSessions.workoutBId, b.id), inArray(partnerSessions.workoutBId, ownedBy(b.userId))),
        and(eq(partnerSessions.workoutBId, b.id), ne(partnerSessions.workoutAId, a.id), inArray(partnerSessions.workoutAId, ownedBy(a.userId))),
      ),
    );
    // Both have it in their history now, so there is nothing left to ask them.
    await tx
      .update(partnerLoggedWorkouts)
      .set({ answer: "mine" satisfies PartnerInviteAnswer })
      .where(
        and(
          isNull(partnerLoggedWorkouts.answer),
          or(and(eq(partnerLoggedWorkouts.workoutId, a.id), eq(partnerLoggedWorkouts.partnerId, b.userId)), and(eq(partnerLoggedWorkouts.workoutId, b.id), eq(partnerLoggedWorkouts.partnerId, a.userId))),
        ),
      );
    const claimed = await tx.insert(partnerSessions).values({ workoutAId: a.id, workoutBId: b.id }).onConflictDoNothing().returning({ id: partnerSessions.id });
    return claimed.length > 0;
  });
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
 * workout to their own history (issue #116), with one push each. The row in `partner_logged_workouts`
 * is the question; it is asked once per workout and friend, and nothing is written to their account.
 * Workouts already linked with the friend's own need no question.
 */
export async function askPartners(db: AnyDb, push: Push, me: Partner, now = new Date()): Promise<void> {
  const notAsked = (friendId: SQLWrapper) => sql`not exists (select 1 from ${partnerLoggedWorkouts} where ${partnerLoggedWorkouts.workoutId} = ${workouts.id} and ${partnerLoggedWorkouts.partnerId} = ${friendId})`;
  const more = sql`t.value->>'userId'`;
  const tagged = await db
    .select()
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, me.userId),
        isNotNull(workouts.finishedAt),
        isNull(workouts.deletedAt),
        or(
          and(isNotNull(workouts.partnerUserId), notAsked(workouts.partnerUserId)),
          sql`exists (select 1 from jsonb_array_elements(${workouts.morePartners}) t where ${more} is not null and ${notAsked(more)})`,
        ),
      ),
    );
  if (!tagged.length) return;
  const friends = new Set((await loadFriends(db, me.userId)).map((f) => f.userId));
  const logged = await withSets(db, tagged.map((w) => w.id));
  for (const w of tagged) {
    if (!logged.has(w.id)) continue;
    const linked = new Set((await linkedWorkouts(db, w.id)).map((x) => x.userId));
    // Not a friend (any more): nobody to ask. The tag may even be a stale id.
    for (const friendId of taggedIds(w)) if (friends.has(friendId)) await askPartner(db, push, me, w, friendId, linked.has(friendId), now);
  }
}

async function askPartner(db: AnyDb, push: Push, me: Partner, w: WorkoutRow, friendId: string, linked: boolean, now: Date): Promise<void> {
  const answer: PartnerInviteAnswer | null = linked || (await askedByAnother(db, w, friendId)) ? "mine" : null;
  const claimed = await db.insert(partnerLoggedWorkouts).values({ workoutId: w.id, partnerId: friendId, askedAt: now, answer }).onConflictDoNothing().returning({ id: partnerLoggedWorkouts.workoutId });
  if (!claimed.length || answer || now.getTime() - w.startedAt.getTime() > PUSH_MAX_AGE_MS) return;
  // They're logging it themselves right now: the two are linked when they finish, so don't disturb.
  const [busy] = await db
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(eq(workouts.userId, friendId), tags(workouts, me.userId), isNull(workouts.finishedAt), isNull(workouts.deletedAt), gte(workouts.startedAt, new Date(w.startedAt.getTime() - PARTNER_SESSION_WINDOW_MS))))
    .limit(1);
  if (busy) return;
  const own = await ownWorkoutAt(db, friendId, w);
  void push
    .notify(friendId, "friends", {
      title: `${me.name} logged your workout together`,
      ...(own ? { body: "You have one of your own from that time. Tap to choose which to keep.", url: "/friends/notifications" } : { body: "Tap to check your sets and add it to your history.", url: `/friends/workouts/${w.id}` }),
      tag: "partner-invite",
    })
    .catch((err: unknown) => console.warn("push failed", err));
}

/**
 * Someone else on the workout has already asked this friend about the same session (issue #132):
 * when Anna adds Tim's workout she tags Bo too, who has Tim's question already. A question where
 * the friend's own sets were logged still goes out after one without them.
 */
async function askedByAnother(db: AnyDb, w: WorkoutRow, friendId: string): Promise<boolean> {
  const others = taggedIds(w).filter((id) => id !== friendId);
  if (!others.length) return false;
  const start = w.startedAt.getTime();
  const rows = await db
    .select({ w: workouts })
    .from(partnerLoggedWorkouts)
    .innerJoin(workouts, eq(workouts.id, partnerLoggedWorkouts.workoutId))
    .where(
      and(
        eq(partnerLoggedWorkouts.partnerId, friendId),
        inArray(workouts.userId, others),
        tags(workouts, friendId),
        tags(workouts, w.userId),
        isNull(workouts.deletedAt),
        gte(workouts.startedAt, new Date(start - PARTNER_SESSION_WINDOW_MS)),
        lte(workouts.startedAt, new Date(start + PARTNER_SESSION_WINDOW_MS)),
      ),
    );
  return rows.some((r) => logsFor(r.w, friendId) || !logsFor(w, friendId));
}

/** The workout's owner entered this friend's sets too. */
const logsFor = (w: WorkoutRow, friendId: string) => workoutPartners(w).some((p) => p.userId === friendId && p.log);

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
      const mine = sets.filter((s) => s.workoutExerciseId === we.id).map((s) => setAsPartner(s, w, friendId));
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
        // The friend may have deleted the workout or changed the tag since.
        tags(workouts, me),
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

/** The others tagged on a friend's workout, as the user may know them: a tag for their own friends, else only the name. */
async function othersTagged(db: AnyDb, me: string, w: WorkoutRow): Promise<Omit<TaggedPartner, "log">[]> {
  const others = workoutPartners(w).filter((p) => p.userId !== me);
  if (!others.length) return [];
  const friends = new Map((await loadFriends(db, me)).map((f) => [f.userId, f]));
  return others.map((p) => (p.userId !== null && friends.get(p.userId)) || { userId: null, name: p.name });
}

async function inviteDetail(db: AnyDb, me: string, { from, w }: { from: Partner; w: WorkoutRow }): Promise<PartnerInviteDetail> {
  const suggested = await suggestedExercises(db, w, me);
  const own = await ownWorkoutAt(db, me, w);
  const others = await othersTagged(db, me, w);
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
    ...(others.length ? { others } : {}),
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
  const others = await othersTagged(db, me.userId, open.w);
  const done = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(partnerLoggedWorkouts)
      .set({ answer: keep })
      .where(and(eq(partnerLoggedWorkouts.workoutId, id), eq(partnerLoggedWorkouts.partnerId, me.userId), isNull(partnerLoggedWorkouts.answer)))
      .returning({ id: partnerLoggedWorkouts.workoutId });
    if (!claimed.length) return false;
    if (own && keep === "theirs") await deleteWorkout(tx, me.userId, own.id, now);
    if (own && keep === "mine") {
      const tagged = workoutPartners(own);
      const missing = [open.from, ...others].filter((p) => !tagged.some((x) => (p.userId === null ? x.name === p.name : x.userId === p.userId)));
      const partners = [...tagged, ...missing.map((p) => ({ userId: p.userId, name: p.name, log: false }))].slice(0, MAX_PARTNERS);
      if (missing.length) await tx.update(workouts).set({ ...partnerColumns(partners), updatedAt: now, syncedAt: sql`clock_timestamp()` }).where(eq(workouts.id, own.id));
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
 * else their name ("you and Bo"). Only linked workouts, where both have it in their history, and
 * never someone who has turned off sharing with friends.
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
  const names = new Map(people.filter((p) => p.shareProfile !== false && p.id !== viewer).map((p) => [p.id, displayName(p.name, p.email)]));
  const out = new Map<string, string>();
  for (const id of new Set(pairs.map(([w]) => w))) {
    const others = pairs.filter(([w]) => w === id).map(([, other]) => other);
    const known = others.flatMap((o) => names.get(o) ?? []).sort((a, b) => a.localeCompare(b));
    const all = [...(others.includes(viewer) ? ["you"] : []), ...known];
    if (all.length) out.set(id, formatNames(all));
  }
  return out;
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

  /** The others' part of a session (their total lifted), and a friend who tagged the user at the same time but isn't tagged back. */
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
      if (logsFor(x.w, me) && (await ownWorkoutAt(db, me, x.w))?.id === id) return c.json(partnerSessionResponseSchema.parse({ ...nothing, conflictWith: x.from.name }));
    }
    const others = await othersInSession(db, w);
    const linked = others && {
      ...others.friend,
      ...(others.names.length > 1 ? { name: formatNames(others.names), names: others.names } : {}),
      volumeKg: await totalLifted(db, others.workoutIds),
    };
    const tagged = workoutPartners(w);
    const [match] = tagged.length < MAX_PARTNERS ? await matchingWorkouts(db, w, partners.map((p) => p.userId).filter((id) => !tagged.some((t) => t.userId === id))) : [];
    return c.json(partnerSessionResponseSchema.parse({ linked, suggestion: partners.find((p) => p.userId === match?.userId) ?? null }));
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
