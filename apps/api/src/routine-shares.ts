import { schema } from "@liftlog/db";
import { routineSharePreviewSchema, routineSharesResponseSchema, shareRoutineRequestSchema, type Exercise, type RoutineShare } from "@liftlog/shared";
import { and, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { noPush, type Push } from "./push";
import { fromDb } from "./rows";

/**
 * Routine sharing (issue #81, SPEC: Friends → Shared routines). The owner shares a routine with
 * friends; each friend accepts or declines. An accepted share makes the routine's rows part of the
 * friend's sync pull (read-only, they keep following the owner's edits) until the owner revokes it,
 * the friend unsubscribes, or the friendship ends.
 */

const { routineShares, routines, routineExercises, routineExerciseTargets, friendships, exercises, user } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };

export const displayName = (name: string | null, email: string) => name?.trim() || email.split("@")[0]!;

const owner = alias(user, "share_owner");
const friend = alias(user, "share_friend");

/** Shares with names, for the API and sync pulls. */
export async function loadShares(db: AnyDb, where: SQL | undefined): Promise<RoutineShare[]> {
  const rows = await db
    .select({
      s: routineShares,
      routineName: routines.name,
      ownerName: owner.name,
      ownerEmail: owner.email,
      friendName: friend.name,
      friendEmail: friend.email,
    })
    .from(routineShares)
    .innerJoin(routines, eq(routines.id, routineShares.routineId))
    .innerJoin(owner, eq(owner.id, routineShares.ownerId))
    .innerJoin(friend, eq(friend.id, routineShares.friendId))
    .where(where)
    .orderBy(routineShares.createdAt);
  return rows.map(({ s, routineName, ownerName, ownerEmail, friendName, friendEmail }) => ({
    id: s.id,
    routineId: s.routineId,
    routineName,
    ownerId: s.ownerId,
    ownerName: displayName(ownerName, ownerEmail),
    friendId: s.friendId,
    friendName: displayName(friendName, friendEmail),
    createdAt: s.createdAt.toISOString(),
    acceptedAt: s.acceptedAt?.toISOString() ?? null,
    endedAt: s.endedAt?.toISOString() ?? null,
    updatedAt: s.updatedAt.toISOString(),
  }));
}

/** Invites waiting for the user to accept or decline. */
export const pendingInvitesFor = (userId: string) => and(eq(routineShares.friendId, userId), isNull(routineShares.acceptedAt), isNull(routineShares.endedAt));

/** Ends every open share between two users (the friendship ended). */
export async function endSharesBetween(db: AnyDb, a: string, b: string) {
  await db
    .update(routineShares)
    .set({ endedAt: sql`now()`, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        isNull(routineShares.endedAt),
        or(and(eq(routineShares.ownerId, a), eq(routineShares.friendId, b)), and(eq(routineShares.ownerId, b), eq(routineShares.friendId, a))),
      ),
    );
}

/** SQL condition: the routine is shared with `userId` (accepted and still open) by the row's owner. */
export const sharedWith = (userId: string, routineId: SQL.Aliased | SQL | unknown, ownerId: unknown): SQL =>
  sql`exists (select 1 from ${routineShares} where ${routineShares.friendId} = ${userId} and ${routineShares.acceptedAt} is not null and ${routineShares.endedAt} is null and ${routineShares.routineId} = ${routineId} and ${routineShares.ownerId} = ${ownerId})`;

/**
 * Other users' custom exercises the user needs: used in a routine shared with them, or in their
 * own workouts (so history keeps its names after a share ends, or after the owner deleted their account). With `since`, only those that
 * changed or became needed after it.
 */
export async function sharedExercises(db: AnyDb, userId: string, since: Date | null): Promise<Exercise[]> {
  return (await sharedExercisesQuery(db, userId, since)).map(toExercise);
}

/**
 * The query behind `sharedExercises`. `since` goes in as an ISO string cast to timestamptz: in raw
 * `sql` a Date is passed to the driver as is, which PGlite accepts but postgres.js (prod) rejects.
 */
export function sharedExercisesQuery(db: AnyDb, userId: string, since: Date | null) {
  const re = routineExercises;
  const we = schema.workoutExercises;
  const s = routineShares;
  const at = since ? sql`${since.toISOString()}::timestamptz` : null;
  const viaShare = sql`exists (select 1 from ${re} join ${s} on ${s.routineId} = ${re.routineId} and ${s.ownerId} = ${re.userId}
    where ${re.exerciseId} = ${exercises.id} and ${re.deletedAt} is null and ${s.friendId} = ${userId}
    and ${s.acceptedAt} is not null and ${s.endedAt} is null
    ${at ? sql`and (${exercises.syncedAt} > ${at} or ${re.syncedAt} > ${at} or ${s.updatedAt} > ${at})` : sql``})`;
  const viaWorkout = sql`exists (select 1 from ${we} where ${we.exerciseId} = ${exercises.id} and ${we.userId} = ${userId}
    ${at ? sql`and (${exercises.syncedAt} > ${at} or ${we.syncedAt} > ${at})` : sql``})`;
  return db
    .select()
    .from(exercises)
    .where(and(eq(exercises.isCustom, true), or(isNull(exercises.ownerId), ne(exercises.ownerId, userId)), or(viaShare, viaWorkout)));
}

export function toExercise(r: typeof exercises.$inferSelect): Exercise {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    primaryMuscles: r.primaryMuscles,
    secondaryMuscles: r.secondaryMuscles,
    equipment: r.equipment,
    category: r.category,
    level: r.level,
    force: r.force,
    mechanic: r.mechanic,
    instructions: r.instructions,
    imagePaths: r.imagePaths,
    trackingType: r.trackingType,
    pregnancyFriendly: r.pregnancyFriendly,
    calisthenics: r.calisthenics,
    crossfit: r.crossfit,
    isCustom: r.isCustom,
    ownerId: r.ownerId,
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
  };
}

async function acceptedFriendIds(db: AnyDb, me: string): Promise<string[]> {
  const rows = await db
    .select({ a: friendships.requesterId, b: friendships.addresseeId })
    .from(friendships)
    .where(and(isNotNull(friendships.acceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
  return rows.map((r) => (r.a === me ? r.b : r.a));
}

/** Pushes are sent in the background; a slow or failing push service never delays or fails the request. */
const notifyLater = (p: Promise<unknown>) => void p.catch((err: unknown) => console.warn("push failed", err));

export function createRoutineShareRoutes(db: AnyDb, push: Push = noPush) {
  const app = new Hono<Vars>();

  /** Share one of your routines with friends. Already open shares are kept; ended ones become new invites. */
  app.post("/", async (c) => {
    const me = c.get("userId");
    const body = shareRoutineRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid share" }, 400);
    const [routine] = await db
      .select({ id: routines.id, name: routines.name })
      .from(routines)
      .where(and(eq(routines.id, body.data.routineId), eq(routines.userId, me), isNull(routines.deletedAt)));
    if (!routine) return c.json({ error: "Routine not found" }, 404);
    const friends = new Set(await acceptedFriendIds(db, me));
    const ids = [...new Set(body.data.friendIds)];
    if (ids.some((id) => !friends.has(id))) return c.json({ error: "You can only share routines with friends" }, 403);

    const invited = await db
      .insert(routineShares)
      .values(ids.map((friendId) => ({ routineId: routine.id, ownerId: me, friendId })))
      .onConflictDoUpdate({
        target: [routineShares.routineId, routineShares.friendId],
        set: { acceptedAt: null, endedAt: null, createdAt: sql`now()`, updatedAt: sql`clock_timestamp()` },
        setWhere: isNotNull(routineShares.endedAt),
      })
      .returning({ friendId: routineShares.friendId });

    const name = displayName(c.get("name"), c.get("email"));
    for (const { friendId } of invited) {
      notifyLater(
        push.notify(friendId, "friends", { title: `${name} shared a routine with you`, body: `${routine.name}. Tap to look at it.`, url: "/friends/notifications", tag: "routine-share" }),
      );
    }
    const shares = await loadShares(db, eq(routineShares.routineId, routine.id));
    return c.json(routineSharesResponseSchema.parse({ shares }), 201);
  });

  /** What a pending invite holds, so the friend can look before answering. Accepted routines come through sync instead. */
  app.get("/:id/preview", compress(), async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "not found" }, 404);
    const [found] = await db
      .select({ routine: routines })
      .from(routineShares)
      .innerJoin(routines, and(eq(routines.id, routineShares.routineId), eq(routines.userId, routineShares.ownerId), isNull(routines.deletedAt)))
      .where(and(eq(routineShares.id, id.data), pendingInvitesFor(c.get("userId"))));
    if (!found) return c.json({ error: "This routine isn't shared with you any more." }, 404);
    const { routine } = found;
    const rows = await db
      .select({ re: routineExercises, exercise: exercises })
      .from(routineExercises)
      .innerJoin(exercises, eq(exercises.id, routineExercises.exerciseId))
      .where(and(eq(routineExercises.routineId, routine.id), eq(routineExercises.userId, routine.userId), isNull(routineExercises.deletedAt)))
      .orderBy(routineExercises.position);
    const targets = rows.length
      ? await db
          .select()
          .from(routineExerciseTargets)
          .where(and(inArray(routineExerciseTargets.routineExerciseId, rows.map((r) => r.re.id)), eq(routineExerciseTargets.userId, routine.userId), isNull(routineExerciseTargets.deletedAt)))
      : [];
    const own = new Map(rows.filter((r) => r.exercise.ownerId !== null).map((r) => [r.exercise.id, toExercise(r.exercise)]));
    return c.json(
      routineSharePreviewSchema.parse({
        routine: fromDb(routine),
        routineExercises: rows.map((r) => fromDb(r.re)),
        routineExerciseTargets: targets.map(fromDb),
        exercises: [...own.values()],
      }),
    );
  });

  /** Accept an invite: the routine starts syncing to the friend's devices. */
  app.post("/:id/accept", async (c) => {
    const me = c.get("userId");
    const id = c.req.param("id");
    const done = await db.transaction(async (tx) => {
      const [share] = await tx
        .update(routineShares)
        .set({ acceptedAt: sql`now()`, updatedAt: sql`clock_timestamp()` })
        .where(and(eq(routineShares.id, id), pendingInvitesFor(me)))
        .returning();
      if (!share) return null;
      // Re-stamp the routine's rows so the friend's next incremental pull picks up all of them.
      const stamp = { syncedAt: sql`clock_timestamp()` };
      await tx.update(routines).set(stamp).where(and(eq(routines.id, share.routineId), eq(routines.userId, share.ownerId)));
      const res = await tx
        .update(routineExercises)
        .set(stamp)
        .where(and(eq(routineExercises.routineId, share.routineId), eq(routineExercises.userId, share.ownerId)))
        .returning({ id: routineExercises.id });
      if (res.length) {
        await tx
          .update(routineExerciseTargets)
          .set(stamp)
          .where(and(inArray(routineExerciseTargets.routineExerciseId, res.map((r) => r.id)), eq(routineExerciseTargets.userId, share.ownerId)));
      }
      return share;
    });
    if (!done) return c.json({ error: "not found" }, 404);
    return c.json(routineSharesResponseSchema.parse({ shares: await loadShares(db, eq(routineShares.id, id)) }));
  });

  /** Decline an invite. */
  app.post("/:id/decline", async (c) => {
    const id = c.req.param("id");
    const done = await db
      .update(routineShares)
      .set({ endedAt: sql`now()`, updatedAt: sql`clock_timestamp()` })
      .where(and(eq(routineShares.id, id), pendingInvitesFor(c.get("userId"))))
      .returning({ id: routineShares.id });
    if (!done.length) return c.json({ error: "not found" }, 404);
    return c.json(routineSharesResponseSchema.parse({ shares: await loadShares(db, eq(routineShares.id, id)) }));
  });

  /** End a share: the owner revokes it (pending or accepted), or the friend unsubscribes. */
  app.delete("/:id", async (c) => {
    const me = c.get("userId");
    const id = c.req.param("id");
    const done = await db
      .update(routineShares)
      .set({ endedAt: sql`now()`, updatedAt: sql`clock_timestamp()` })
      .where(and(eq(routineShares.id, id), isNull(routineShares.endedAt), or(eq(routineShares.ownerId, me), eq(routineShares.friendId, me))))
      .returning({ id: routineShares.id });
    if (!done.length) return c.json({ error: "not found" }, 404);
    return c.json(routineSharesResponseSchema.parse({ shares: await loadShares(db, eq(routineShares.id, id)) }));
  });

  return app;
}
