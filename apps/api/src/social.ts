import { schema } from "@liftlog/db";
import {
  addFriendRequestSchema,
  CHEER_REPLIES,
  cheerReplyRequestSchema,
  cheerRequestSchema,
  CHEERS,
  friendsBadgeResponseSchema,
  friendsResponseSchema,
  highFiveRequestSchema,
  profileSettingsSchema,
  profileSummarySchema,
  QUESTION_DAYS,
  repliesTo,
  type CheerId,
  type HighFiver,
  type ProfileSettings,
  type ProfileSummary,
} from "@liftlog/shared";
import { and, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { buildFeed } from "./feed";
import { noPush, type Push } from "./push";
import { countInvites, loadFriends, loadInvites, trainedWith, workoutsTogether } from "./partners";
import { displayName, endSharesBetween, loadShares, pendingInvitesFor } from "./routine-shares";

const { user, profiles, friendships, highFives, cheers, userAvatars } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };

const DEFAULTS: ProfileSettings = { weeklyGoal: 3, shareProfile: true, shareRecords: true };

/** Settings and the published summary (the user's own data). */
export function createProfileRoutes(db: AnyDb) {
  const app = new Hono<Vars>();

  app.get("/settings", async (c) => {
    const [row] = await db.select().from(profiles).where(eq(profiles.userId, c.get("userId")));
    return c.json(profileSettingsSchema.parse(row ? { weeklyGoal: row.weeklyGoal, shareProfile: row.shareProfile, shareRecords: row.shareRecords } : DEFAULTS));
  });

  app.put("/settings", async (c) => {
    const body = profileSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid settings" }, 400);
    const now = new Date();
    await db
      .insert(profiles)
      .values({ userId: c.get("userId"), ...body.data, updatedAt: now })
      .onConflictDoUpdate({ target: profiles.userId, set: { ...body.data, updatedAt: now } });
    return c.json(body.data);
  });

  app.put("/summary", async (c) => {
    const body = profileSummarySchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid summary" }, 400);
    const now = new Date();
    await db
      .insert(profiles)
      .values({ userId: c.get("userId"), weeklyGoal: body.data.weeklyGoal, summary: body.data, summaryUpdatedAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: profiles.userId, set: { summary: body.data, summaryUpdatedAt: now } });
    return c.body(null, 204);
  });

  return app;
}

const accepted = (name: string, userId: string) => ({ title: `${name} accepted your friend request`, body: "You can now follow each other's streaks and send high-fives.", url: `/friends/${encodeURIComponent(userId)}`, tag: "friend-accepted" });

/** Pushes are sent in the background; a slow or failing push service never delays or fails the request. */
const notifyLater = (p: Promise<unknown>) => void p.catch((err: unknown) => console.warn("push failed", err));

const DAY = 86_400_000;
/** Cheers to the user that haven't been shown or answered. */
const newCheers = (me: string) => and(eq(cheers.toUserId, me), isNull(cheers.seenAt), isNull(cheers.reply));
/** Answers to the user's own cheers that they haven't seen. */
const newReplies = (me: string) => and(eq(cheers.fromUserId, me), isNotNull(cheers.reply), isNull(cheers.replySeenAt));
/** People who accepted the user's request, when they haven't seen that. */
const newFriends = (me: string) => and(eq(friendships.requesterId, me), isNotNull(friendships.acceptedAt), isNull(friendships.acceptedSeenAt));

/** Of the user's own workouts, the high-fives sent along with the friends list: the newest ones. */
const OWN_HIGH_FIVES = 300;

/**
 * Who gave a high-five: to the friends' `workoutIds` (besides the viewer, whose own are in `givenHighFives`)
 * and to the viewer's own workouts. On a friend's workout, someone who doesn't share their profile is left
 * out, like in `trainedWith()`, and only the viewer's friends come with a picture.
 */
async function workoutHighFives(db: AnyDb, viewer: string, friends: string[], workoutIds: string[]) {
  const given = (where: SQL | undefined) =>
    db
      .select({ workoutId: highFives.ref, userId: user.id, name: user.name, email: user.email, shareProfile: profiles.shareProfile, avatarHash: userAvatars.hash })
      .from(highFives)
      .innerJoin(user, eq(user.id, highFives.fromUserId))
      .leftJoin(profiles, eq(profiles.userId, user.id))
      .leftJoin(userAvatars, eq(userAvatars.userId, user.id))
      .where(and(eq(highFives.kind, "workout"), where))
      .orderBy(desc(highFives.createdAt));
  const byWorkout = (rows: Awaited<ReturnType<typeof given>>) => {
    const out = new Map<string, HighFiver[]>();
    for (const r of rows) out.set(r.workoutId, [...(out.get(r.workoutId) ?? []), { userId: r.userId, name: displayName(r.name, r.email), avatarHash: friends.includes(r.userId) ? r.avatarHash : null }]);
    return out;
  };
  const theirs = workoutIds.length ? await given(and(inArray(highFives.toUserId, friends), inArray(highFives.ref, workoutIds), ne(highFives.fromUserId, viewer))) : [];
  const own = await given(eq(highFives.toUserId, viewer)).limit(OWN_HIGH_FIVES);
  return { friends: byWorkout(theirs.filter((r) => r.shareProfile !== false)), own: Object.fromEntries(byWorkout(own)) };
}

/** Friend requests, friends' shared summaries, high-fives and cheers. */
export function createFriendRoutes(db: AnyDb, push: Push = noPush) {
  const app = new Hono<Vars>();

  const pairWith = (me: string, other: string) =>
    or(and(eq(friendships.requesterId, me), eq(friendships.addresseeId, other)), and(eq(friendships.requesterId, other), eq(friendships.addresseeId, me)));

  async function friendIds(me: string): Promise<string[]> {
    const rows = await db
      .select({ a: friendships.requesterId, b: friendships.addresseeId })
      .from(friendships)
      .where(and(isNotNull(friendships.acceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
    return rows.map((r) => (r.a === me ? r.b : r.a));
  }

  app.get("/", compress(), async (c) => {
    const me = c.get("userId");
    const ids = await friendIds(me);
    const people = ids.length
      ? await db
          .select({ id: user.id, name: user.name, email: user.email, summary: profiles.summary, updatedAt: profiles.summaryUpdatedAt, shareProfile: profiles.shareProfile, shareRecords: profiles.shareRecords, avatarHash: userAvatars.hash })
          .from(user)
          .leftJoin(profiles, eq(profiles.userId, user.id))
          .leftJoin(userAvatars, eq(userAvatars.userId, user.id))
          .where(inArray(user.id, ids))
      : [];
    // High-fives from the last ~2 months are enough to mark the current streak week and last workout as "sent".
    const given = ids.length
      ? await db
          .select({ to: highFives.toUserId, kind: highFives.kind, ref: highFives.ref })
          .from(highFives)
          .where(and(eq(highFives.fromUserId, me), inArray(highFives.toUserId, ids), gte(highFives.createdAt, new Date(Date.now() - 60 * 86400000))))
      : [];

    const cheered = ids.length
      ? await db
          .select({ to: cheers.toUserId, cheer: cheers.cheer, day: cheers.day })
          .from(cheers)
          .where(and(eq(cheers.fromUserId, me), inArray(cheers.toUserId, ids), gte(cheers.createdAt, new Date(Date.now() - 60 * 86400000))))
          .orderBy(desc(cheers.day))
      : [];

    const pending = await db
      .select({ id: friendships.id, requesterId: friendships.requesterId, addresseeId: friendships.addresseeId, createdAt: friendships.createdAt })
      .from(friendships)
      .where(and(isNull(friendships.acceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
    const otherIds = pending.map((p) => (p.requesterId === me ? p.addresseeId : p.requesterId));
    const others = otherIds.length ? await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(inArray(user.id, otherIds)) : [];
    const who = new Map(others.map((o) => [o.id, o]));
    const request = (p: (typeof pending)[number]) => {
      const o = who.get(p.requesterId === me ? p.addresseeId : p.requesterId)!;
      return { id: p.id, name: displayName(o.name, o.email), email: o.email, createdAt: p.createdAt.toISOString() };
    };

    const received = await db
      .select({ id: highFives.id, kind: highFives.kind, ref: highFives.ref, createdAt: highFives.createdAt, name: user.name, email: user.email })
      .from(highFives)
      .innerJoin(user, eq(user.id, highFives.fromUserId))
      .where(and(eq(highFives.toUserId, me), isNull(highFives.seenAt)))
      .orderBy(sql`${highFives.createdAt} desc`)
      .limit(20);

    const receivedCheers = await db
      .select({ id: cheers.id, cheer: cheers.cheer, createdAt: cheers.createdAt, seenAt: cheers.seenAt, name: user.name, email: user.email })
      .from(cheers)
      .innerJoin(user, eq(user.id, cheers.fromUserId))
      .where(or(newCheers(me), and(eq(cheers.toUserId, me), eq(cheers.cheer, "together"), isNull(cheers.reply), gte(cheers.createdAt, new Date(Date.now() - QUESTION_DAYS * DAY)))))
      .orderBy(desc(cheers.createdAt))
      .limit(20);

    const replies = await db
      .select({ id: cheers.id, cheer: cheers.cheer, reply: cheers.reply, repliedAt: cheers.repliedAt, name: user.name, email: user.email })
      .from(cheers)
      .innerJoin(user, eq(user.id, cheers.toUserId))
      .where(newReplies(me))
      .orderBy(desc(cheers.repliedAt))
      .limit(20);

    const saidYes = await db.select({ id: friendships.id, userId: friendships.addresseeId }).from(friendships).where(newFriends(me)).orderBy(desc(friendships.acceptedAt)).limit(20);

    const routineInvites = await loadShares(db, pendingInvitesFor(me));
    const together = ids.length ? await workoutsTogether(db, me) : new Map<string, number>();
    /** What each friend shares right now, by their current switches. */
    const shared = new Map(
      people.flatMap((p) => {
        if (p.shareProfile === false || !p.summary) return [];
        const s = p.summary as ProfileSummary;
        return [[p.id, p.shareRecords === false ? { ...s, records: undefined } : s] as const];
      }),
    );
    const workoutIds = [...shared.values()].flatMap((s) => [...(s.lastWorkout ? [s.lastWorkout.id] : []), ...(s.recentWorkouts ?? []).map((w) => w.id)]);
    const withWhom = await trainedWith(db, [...new Set(workoutIds)], me);
    const givers = await workoutHighFives(db, me, ids, [...new Set(workoutIds)]);

    return c.json(
      friendsResponseSchema.parse({
        friends: people
          .map((p) => {
            const s = shared.get(p.id);
            // `week` (volume, time) is only for the owner's own Friday summary, never for friends. Workouts are in the feed.
            const summary = s ? { ...s, week: undefined, recentWorkouts: undefined } : null;
            return {
              userId: p.id,
              name: displayName(p.name, p.email),
              summary,
              updatedAt: summary && p.updatedAt ? p.updatedAt.toISOString() : null,
              givenHighFives: given.filter((g) => g.to === p.id).map((g) => ({ kind: g.kind, ref: g.ref })),
              lastCheer: cheered.find((x) => x.to === p.id) ?? null,
              avatarHash: p.avatarHash,
              workoutsTogether: together.get(p.id) ?? 0,
              lastWorkoutWith: summary?.lastWorkout ? withWhom.get(summary.lastWorkout.id) : undefined,
            };
          })
          .sort((a, b) => (b.summary?.streak ?? -1) - (a.summary?.streak ?? -1) || a.name.localeCompare(b.name)),
        incoming: pending.filter((p) => p.addresseeId === me).map(request),
        outgoing: pending.filter((p) => p.requesterId === me).map(request),
        highFives: received.map((r) => ({ id: r.id, fromName: displayName(r.name, r.email), kind: r.kind, ref: r.ref, createdAt: r.createdAt.toISOString() })),
        cheers: receivedCheers.map((r) => ({ id: r.id, fromName: displayName(r.name, r.email), cheer: r.cheer, createdAt: r.createdAt.toISOString(), seen: r.seenAt !== null })),
        cheerReplies: replies.map((r) => ({ id: r.id, fromName: displayName(r.name, r.email), cheer: r.cheer, reply: r.reply, createdAt: r.repliedAt!.toISOString() })),
        newFriends: saidYes.flatMap((r) => {
          const p = people.find((x) => x.id === r.userId);
          return p ? [{ id: r.id, userId: p.id, name: displayName(p.name, p.email), avatarHash: p.avatarHash }] : [];
        }),
        routineInvites,
        workoutInvites: await loadInvites(db, me),
        feed: buildFeed(people.map((p) => ({ userId: p.id, summary: shared.get(p.id) ?? null })), withWhom, givers.friends),
        workoutHighFives: givers.own,
      }),
    );
  });

  /** Cheap check for the tab dot (and who can be tagged on a workout), called on app start/resume (never polled). */
  app.get("/badge", async (c) => {
    const me = c.get("userId");
    const [req] = await db.select({ n: sql<number>`count(*)::int` }).from(friendships).where(and(eq(friendships.addresseeId, me), isNull(friendships.acceptedAt)));
    const [hf] = await db.select({ n: sql<number>`count(*)::int` }).from(highFives).where(and(eq(highFives.toUserId, me), isNull(highFives.seenAt)));
    const [ch] = await db.select({ n: sql<number>`count(*)::int` }).from(cheers).where(newCheers(me));
    const [re] = await db.select({ n: sql<number>`count(*)::int` }).from(cheers).where(newReplies(me));
    const [nf] = await db.select({ n: sql<number>`count(*)::int` }).from(friendships).where(newFriends(me));
    const [ri] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.routineShares).where(pendingInvitesFor(me));
    return c.json(friendsBadgeResponseSchema.parse({ incoming: req?.n ?? 0, highFives: hf?.n ?? 0, cheers: ch?.n ?? 0, cheerReplies: re?.n ?? 0, newFriends: nf?.n ?? 0, routineInvites: ri?.n ?? 0, workoutInvites: await countInvites(db, me), partners: await loadFriends(db, me) }));
  });

  /**
   * Ask someone by email. The answer is the same whether or not they have an account, so the
   * endpoint can't be used to find out who uses Crosscut. If they already asked you, you're now friends.
   */
  app.post("/requests", async (c) => {
    const body = addFriendRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Enter a valid email address" }, 400);
    const me = c.get("userId");
    if (body.data.email === c.get("email").toLowerCase()) return c.json({ error: "That's your own email" }, 400);
    const [other] = await db.select({ id: user.id }).from(user).where(sql`lower(${user.email}) = ${body.data.email}`);
    if (other) {
      const name = displayName(c.get("name"), c.get("email"));
      const [existing] = await db.select().from(friendships).where(pairWith(me, other.id));
      if (!existing) {
        await db.insert(friendships).values({ requesterId: me, addresseeId: other.id });
        notifyLater(push.notify(other.id, "friends", { title: `${name} wants to be friends on Crosscut`, body: "Tap to see the request", url: "/friends/notifications", tag: "friend-request" }));
      } else if (!existing.acceptedAt && existing.addresseeId === me) {
        await db.update(friendships).set({ acceptedAt: new Date() }).where(eq(friendships.id, existing.id));
        notifyLater(push.notify(other.id, "friends", accepted(name, me)));
      }
    }
    return c.json({ ok: true }, 202);
  });

  app.post("/requests/:id/accept", async (c) => {
    const done = await db
      .update(friendships)
      .set({ acceptedAt: new Date() })
      .where(and(eq(friendships.id, c.req.param("id")), eq(friendships.addresseeId, c.get("userId")), isNull(friendships.acceptedAt)))
      .returning({ requesterId: friendships.requesterId });
    if (!done.length) return c.json({ error: "not found" }, 404);
    notifyLater(push.notify(done[0]!.requesterId, "friends", accepted(displayName(c.get("name"), c.get("email")), c.get("userId"))));
    return c.json({ ok: true });
  });

  /** Decline an incoming request or cancel your own. */
  app.delete("/requests/:id", async (c) => {
    const me = c.get("userId");
    await db
      .delete(friendships)
      .where(and(eq(friendships.id, c.req.param("id")), isNull(friendships.acceptedAt), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
    return c.json({ ok: true });
  });

  app.delete("/:userId", async (c) => {
    const removed = await db
      .delete(friendships)
      .where(and(pairWith(c.get("userId"), c.req.param("userId")), isNotNull(friendships.acceptedAt)))
      .returning({ id: friendships.id });
    // Shared routines only go to friends.
    if (removed.length) await endSharesBetween(db, c.get("userId"), c.req.param("userId"));
    return c.json({ ok: true });
  });

  app.post("/:userId/high-fives", async (c) => {
    const me = c.get("userId");
    const to = c.req.param("userId");
    const body = highFiveRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid high-five" }, 400);
    if (!(await friendIds(me)).includes(to)) return c.json({ error: "You can only high-five friends" }, 403);
    await db.insert(highFives).values({ fromUserId: me, toUserId: to, ...body.data }).onConflictDoNothing();
    return c.json({ ok: true }, 201);
  });

  /** Once per friend and day (the sender's local day); only the first one is saved and pushed. */
  app.post("/:userId/cheers", async (c) => {
    const me = c.get("userId");
    const to = c.req.param("userId");
    const body = cheerRequestSchema.safeParse(await c.req.json().catch(() => null));
    // Local days are at most one away from the UTC day; anything else would get around the limit.
    if (!body.success || Math.abs(Date.parse(body.data.day) - Date.parse(new Date().toISOString().slice(0, 10))) > 86400000) return c.json({ error: "Invalid cheer" }, 400);
    if (!(await friendIds(me)).includes(to)) return c.json({ error: "You can only cheer friends on" }, 403);
    const saved = await db.insert(cheers).values({ fromUserId: me, toUserId: to, ...body.data }).onConflictDoNothing().returning({ id: cheers.id });
    if (saved.length) {
      const name = displayName(c.get("name"), c.get("email"));
      notifyLater(push.notify(to, "friends", { title: `${name} is cheering for you`, body: CHEERS[body.data.cheer], url: "/friends/notifications", tag: `cheer-${me}` }));
    }
    return c.json({ ok: true }, 201);
  });

  /** Answer a cheer, once. A repeated request (a lost answer) changes nothing. Only a real answer is pushed; a thank you waits behind the bell. */
  app.post("/cheers/:id/reply", async (c) => {
    const me = c.get("userId");
    const id = z.uuid().safeParse(c.req.param("id"));
    const body = cheerReplyRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!id.success || !body.success) return c.json({ error: "Invalid answer" }, 400);
    const { reply } = body.data;
    const mine = and(eq(cheers.id, id.data), eq(cheers.toUserId, me));
    const [cheer] = await db.select({ from: cheers.fromUserId, cheer: cheers.cheer }).from(cheers).where(mine);
    if (!cheer || !(await friendIds(me)).includes(cheer.from)) return c.json({ error: "not found" }, 404);
    if (!repliesTo(cheer.cheer as CheerId).includes(reply)) return c.json({ error: "Invalid answer" }, 400);
    const now = new Date();
    const saved = await db.update(cheers).set({ reply, repliedAt: now, seenAt: now }).where(and(mine, isNull(cheers.reply))).returning({ id: cheers.id });
    if (saved.length && reply !== "thanks") {
      const name = displayName(c.get("name"), c.get("email"));
      notifyLater(push.notify(cheer.from, "friends", { title: `${name}: ${CHEER_REPLIES[reply]}`, body: `You said: ${CHEERS[cheer.cheer as CheerId]}`, url: "/friends/notifications", tag: `cheer-reply-${me}` }));
    }
    return c.json({ ok: true });
  });

  /** The notifications page has shown what's new: high-fives, cheers, answers and new friends. */
  app.post("/high-fives/seen", async (c) => {
    const me = c.get("userId");
    const now = new Date();
    await db.update(highFives).set({ seenAt: now }).where(and(eq(highFives.toUserId, me), isNull(highFives.seenAt)));
    await db.update(cheers).set({ seenAt: now }).where(and(eq(cheers.toUserId, me), isNull(cheers.seenAt)));
    await db.update(cheers).set({ replySeenAt: now }).where(newReplies(me));
    await db.update(friendships).set({ acceptedSeenAt: now }).where(newFriends(me));
    return c.json({ ok: true });
  });

  return app;
}
