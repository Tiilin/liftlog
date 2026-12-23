import { schema } from "@liftlog/db";
import {
  addFriendRequestSchema,
  friendsBadgeResponseSchema,
  friendsResponseSchema,
  highFiveRequestSchema,
  profileSettingsSchema,
  profileSummarySchema,
  type PartnerState,
  type ProfileSettings,
  type ProfileSummary,
} from "@liftlog/shared";
import { and, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AnyDb } from "./auth";
import { noPush, type Push } from "./push";
import { loadConflicts, loadPartners, workoutsTogether } from "./partners";
import { displayName, endSharesBetween, loadShares, pendingInvitesFor } from "./routine-shares";

const { user, profiles, friendships, highFives, userAvatars } = schema;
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

const accepted = (name: string) => ({ title: `${name} accepted your friend request`, body: "You can now follow each other's streaks and send high-fives.", url: "/friends", tag: "friend-accepted" });

/** Pushes are sent in the background; a slow or failing push service never delays or fails the request. */
const notifyLater = (p: Promise<unknown>) => void p.catch((err: unknown) => console.warn("push failed", err));

/** Friend requests, friends' shared summaries and high-fives. */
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

  app.get("/", async (c) => {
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
      .select({ id: highFives.id, kind: highFives.kind, createdAt: highFives.createdAt, name: user.name, email: user.email })
      .from(highFives)
      .innerJoin(user, eq(user.id, highFives.fromUserId))
      .where(and(eq(highFives.toUserId, me), isNull(highFives.seenAt)))
      .orderBy(sql`${highFives.createdAt} desc`)
      .limit(20);

    const routineInvites = await loadShares(db, pendingInvitesFor(me));
    const partnerRows = await db
      .select({ a: friendships.requesterId, b: friendships.addresseeId, by: friendships.partnerRequestedBy, at: friendships.partnerAcceptedAt, aMayLog: friendships.requesterMayLogAt, bMayLog: friendships.addresseeMayLogAt })
      .from(friendships)
      .where(and(isNotNull(friendships.acceptedAt), isNotNull(friendships.partnerRequestedBy), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))));
    const partnerStates = new Map(partnerRows.map((r): [string, PartnerState] => [r.a === me ? r.b : r.a, r.at ? "partners" : r.by === me ? "sent" : "received"]));
    const logging = new Map(
      partnerRows.map((r) => {
        const [mine, theirs] = r.a === me ? [r.aMayLog, r.bMayLog] : [r.bMayLog, r.aMayLog];
        return [r.a === me ? r.b : r.a, { mayLogForMe: theirs !== null, mayLogForThem: mine !== null }];
      }),
    );
    const together = [...partnerStates.values()].includes("partners") ? await workoutsTogether(db, me) : new Map<string, number>();

    return c.json(
      friendsResponseSchema.parse({
        friends: people
          .map((p) => {
            const shared = p.shareProfile !== false && p.summary ? (p.summary as ProfileSummary) : null;
            // `week` (volume, time) is only for the owner's own Friday summary, never for friends.
            const summary = shared ? { ...shared, week: undefined, records: p.shareRecords === false ? undefined : shared.records } : null;
            return {
              userId: p.id,
              name: displayName(p.name, p.email),
              summary,
              updatedAt: summary && p.updatedAt ? p.updatedAt.toISOString() : null,
              givenHighFives: given.filter((g) => g.to === p.id).map((g) => ({ kind: g.kind, ref: g.ref })),
              avatarHash: p.avatarHash,
              partner: partnerStates.get(p.id) ?? "none",
              ...(partnerStates.get(p.id) === "partners" ? { workoutsTogether: together.get(p.id) ?? 0, ...logging.get(p.id) } : {}),
            };
          })
          .sort((a, b) => (b.summary?.streak ?? -1) - (a.summary?.streak ?? -1) || a.name.localeCompare(b.name)),
        incoming: pending.filter((p) => p.addresseeId === me).map(request),
        outgoing: pending.filter((p) => p.requesterId === me).map(request),
        highFives: received.map((r) => ({ id: r.id, fromName: displayName(r.name, r.email), kind: r.kind, createdAt: r.createdAt.toISOString() })),
        routineInvites,
        partnerConflicts: await loadConflicts(db, me),
      }),
    );
  });

  /** Cheap check for the tab dot (and who the training partners are), called on app start/resume (never polled). */
  app.get("/badge", async (c) => {
    const me = c.get("userId");
    const [req] = await db.select({ n: sql<number>`count(*)::int` }).from(friendships).where(and(eq(friendships.addresseeId, me), isNull(friendships.acceptedAt)));
    const [hf] = await db.select({ n: sql<number>`count(*)::int` }).from(highFives).where(and(eq(highFives.toUserId, me), isNull(highFives.seenAt)));
    const [ri] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.routineShares).where(pendingInvitesFor(me));
    const [pr] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(friendships)
      .where(
        and(
          isNotNull(friendships.acceptedAt),
          isNull(friendships.partnerAcceptedAt),
          isNotNull(friendships.partnerRequestedBy),
          ne(friendships.partnerRequestedBy, me),
          or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me)),
        ),
      );
    const partners = await loadPartners(db, me);
    return c.json(friendsBadgeResponseSchema.parse({ incoming: req?.n ?? 0, highFives: hf?.n ?? 0, routineInvites: ri?.n ?? 0, partnerRequests: pr?.n ?? 0, partnerConflicts: (await loadConflicts(db, me)).length, partners }));
  });

  /**
   * Ask someone by email. The answer is the same whether or not they have an account, so the
   * endpoint can't be used to find out who uses Liftlog. If they already asked you, you're now friends.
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
        notifyLater(push.notify(other.id, "friends", { title: `${name} wants to be friends on Liftlog`, body: "Tap to see the request", url: "/friends", tag: "friend-request" }));
      } else if (!existing.acceptedAt && existing.addresseeId === me) {
        await db.update(friendships).set({ acceptedAt: new Date() }).where(eq(friendships.id, existing.id));
        notifyLater(push.notify(other.id, "friends", accepted(name)));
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
    notifyLater(push.notify(done[0]!.requesterId, "friends", accepted(displayName(c.get("name"), c.get("email")))));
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

  /**
   * Ask a friend to be training partners, or accept when they already asked (issue #82). Both have
   * to say yes here before any sets are shared.
   */
  app.post("/:userId/partner", async (c) => {
    const me = c.get("userId");
    const other = c.req.param("userId");
    const name = displayName(c.get("name"), c.get("email"));
    const friends = and(pairWith(me, other), isNotNull(friendships.acceptedAt));
    const accepted = await db
      .update(friendships)
      .set({ partnerAcceptedAt: new Date() })
      .where(and(friends, eq(friendships.partnerRequestedBy, other), isNull(friendships.partnerAcceptedAt)))
      .returning({ id: friendships.id });
    if (accepted.length) {
      notifyLater(push.notify(other, "friends", { title: `You and ${name} are training partners`, body: "Pick each other on your next workout together.", url: `/friends/${me}`, tag: "partner-accepted" }));
      return c.json({ ok: true });
    }
    const asked = await db
      .update(friendships)
      .set({ partnerRequestedBy: me })
      .where(and(friends, isNull(friendships.partnerRequestedBy)))
      .returning({ id: friendships.id });
    if (asked.length) {
      notifyLater(push.notify(other, "friends", { title: `${name} wants to be training partners`, body: "Tap to see the request", url: "/friends", tag: "partner-request" }));
      return c.json({ ok: true }, 201);
    }
    const [existing] = await db.select({ id: friendships.id }).from(friendships).where(friends);
    return existing ? c.json({ ok: true }) : c.json({ error: "You can only train together with friends" }, 403);
  });

  /** Decline or cancel a request, or stop being partners. Sharing stops at once for both. */
  app.delete("/:userId/partner", async (c) => {
    await db
      .update(friendships)
      .set({ partnerRequestedBy: null, partnerAcceptedAt: null, requesterMayLogAt: null, addresseeMayLogAt: null })
      .where(pairWith(c.get("userId"), c.req.param("userId")));
    return c.json({ ok: true });
  });

  /**
   * Let a training partner log workouts for you (issue #111), or take that back. Always set by the
   * person whose account it is about, one direction at a time.
   */
  const setMayLog = async (me: string, other: string, at: Date | null) => {
    const partners = and(pairWith(me, other), isNotNull(friendships.acceptedAt), isNotNull(friendships.partnerAcceptedAt));
    const [row] = await db.select().from(friendships).where(partners);
    if (!row) return null;
    const key = row.requesterId === other ? "requesterMayLogAt" : "addresseeMayLogAt";
    // `partners` again: the partnership may have ended since the read.
    const changed = await db.update(friendships).set({ [key]: at }).where(and(partners, at ? isNull(friendships[key]) : isNotNull(friendships[key]))).returning({ id: friendships.id });
    return changed.length > 0;
  };

  app.post("/:userId/partner/logging", async (c) => {
    const other = c.req.param("userId");
    const changed = await setMayLog(c.get("userId"), other, new Date());
    if (changed === null) return c.json({ error: "You aren't training partners" }, 403);
    const name = displayName(c.get("name"), c.get("email"));
    if (changed) notifyLater(push.notify(other, "friends", { title: `You can log workouts for ${name}`, body: `Turn on "Log ${name}'s sets too" the next time you train together.`, url: `/friends/${c.get("userId")}`, tag: "partner-logging" }));
    return c.json({ ok: true });
  });

  app.delete("/:userId/partner/logging", async (c) => {
    await setMayLog(c.get("userId"), c.req.param("userId"), null);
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

  app.post("/high-fives/seen", async (c) => {
    await db.update(highFives).set({ seenAt: new Date() }).where(and(eq(highFives.toUserId, c.get("userId")), isNull(highFives.seenAt)));
    return c.json({ ok: true });
  });

  return app;
}
