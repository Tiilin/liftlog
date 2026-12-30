import { schema } from "@liftlog/db";
import {
  allInvitesResponseSchema,
  createInviteRequestSchema,
  createInviteResponseSchema,
  inviteSettingsSchema,
  invitesResponseSchema,
  MAX_INVITES_PER_DAY,
  MAX_PENDING_INVITES,
  type Invite,
} from "@liftlog/shared";
import { and, desc, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono, type Context } from "hono";
import { inviteKeys } from "./invitations";
import type { Access } from "./access";
import type { AnyDb } from "./auth";
import { createLimiter } from "./limit";
import type { Mailer } from "./mailer";
import { displayName } from "./routine-shares";

const { appSettings, invites, user } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };

const DAY_MS = 24 * 3600_000;
const FRIENDS_CAN_INVITE = "friends_can_invite";
const inviter = alias(user, "inviter");

async function friendsCanInvite(db: AnyDb): Promise<boolean> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, FRIENDS_CAN_INVITE));
  return row?.value !== false;
}

/** Open invites, newest first, with who sent them and when the person joined. */
const listInvites = (db: AnyDb, where?: SQL) =>
  db
    .select({ id: invites.id, email: invites.email, createdAt: invites.createdAt, joinedAt: user.createdAt, invitedBy: invites.invitedBy, inviterName: inviter.name, inviterEmail: inviter.email })
    .from(invites)
    .leftJoin(user, sql`lower(${user.email}) = ${invites.email}`)
    .leftJoin(inviter, eq(inviter.id, invites.invitedBy))
    .where(and(isNull(invites.revokedAt), where))
    .orderBy(desc(invites.createdAt));
type Row = Awaited<ReturnType<typeof listInvites>>[number];

const toJson = (r: Row): Invite => ({ id: r.id, email: r.email, createdAt: r.createdAt.toISOString(), joinedAt: r.joinedAt?.toISOString() ?? null });
/** For the inviter: an account from before the invite doesn't show, since that would tell who uses Crosscut. */
const toOwnJson = (r: Row): Invite => toJson(r.joinedAt && r.joinedAt < r.createdAt ? { ...r, joinedAt: null } : r);

type Refusal = { status: 403 | 409 | 429; error: string };

/** Everyone invites through the same handlers; admins without the limits, and they can remove anyone's invite. */
function inviteHandlers(db: AnyDb, access: Access, mailer: Mailer, appUrl: string, secret: string) {
  // Refused tries count too, so nobody can go through a list of addresses to see who is invited.
  const mayTry = createLimiter(20, DAY_MS);

  /** Saves the invite, or says why not. Locks the user's row so two at once can't pass the limit together. */
  const save = (me: string, email: string, admin: boolean): Promise<Refusal | null> =>
    db.transaction(async (tx) => {
      await tx.select({ id: user.id }).from(user).where(eq(user.id, me)).for("update");
      const [old] = await tx.select().from(invites).where(eq(invites.email, email));
      if (!admin) {
        const recent = new Date(Date.now() - DAY_MS);
        if (old && !old.revokedAt) return { status: 409, error: "This email has already been invited." };
        if (old && old.createdAt > recent) return { status: 429, error: "This email was invited a moment ago. Try again tomorrow." };
        if ((await listInvites(tx, eq(invites.invitedBy, me))).filter((r) => !toOwnJson(r).joinedAt).length >= MAX_PENDING_INVITES) {
          return { status: 409, error: `You already have ${MAX_PENDING_INVITES} invites waiting.` };
        }
        const today = await tx.select({ id: invites.id }).from(invites).where(and(eq(invites.invitedBy, me), gt(invites.createdAt, recent)));
        if (today.length >= MAX_INVITES_PER_DAY) return { status: 429, error: "That's all the invites for today. Try again tomorrow." };
      }
      // Re-inviting a removed address brings the invite back.
      const values = { email, invitedBy: old && !old.revokedAt ? old.invitedBy : me, createdAt: new Date(), revokedAt: null };
      await tx.insert(invites).values(values).onConflictDoUpdate({ target: invites.email, set: values });
      return null;
    });

  return {
    async create(c: Context<Vars>) {
      const me = c.get("userId");
      const admin = access.isAdmin(c.get("email"));
      if (!admin && !(await friendsCanInvite(db))) return c.json({ error: "Invites are turned off right now." }, 403);
      const body = createInviteRequestSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Enter a valid email address" }, 400);
      if (!admin && !mayTry(me)) return c.json({ error: "That's all the invites for today. Try again tomorrow." }, 429);
      const { email } = body.data;
      const refused = await save(me, email, admin);
      if (refused) return c.json({ error: refused.error }, refused.status);

      const [row] = await listInvites(db, eq(invites.email, email));
      // Only the mail has these: whoever sees them can become the invited person.
      const { token, code } = inviteKeys(secret, row!);
      let emailed = false;
      try {
        emailed = (await mailer.sendInvite?.(email, displayName(c.get("name"), c.get("email")), { joinUrl: `${appUrl.replace(/\/$/, "")}/join/${token}`, code })) ?? false;
      } catch (e) {
        console.error("Invite email failed", e);
      }
      return c.json(createInviteResponseSchema.parse({ invite: (admin ? toJson : toOwnJson)(row!), emailed, appUrl }), 201);
    },

    /** Withdraw a pending invite. People who already joined keep their account. */
    async remove(c: Context<Vars>) {
      const mine = access.isAdmin(c.get("email")) ? undefined : eq(invites.invitedBy, c.get("userId"));
      await db.update(invites).set({ revokedAt: new Date() }).where(and(sql`${invites.id}::text = ${c.req.param("id")}`, isNull(invites.revokedAt), mine));
      return c.json({ ok: true });
    },
  };
}

/** Invites for everyone (issue #186): only your own, a few unanswered at a time. */
export function createInviteRoutes(db: AnyDb, access: Access, mailer: Mailer, appUrl: string, secret: string) {
  const app = new Hono<Vars>();
  const { create, remove } = inviteHandlers(db, access, mailer, appUrl, secret);

  app.get("/", async (c) => {
    const admin = access.isAdmin(c.get("email"));
    const rows = await listInvites(db, eq(invites.invitedBy, c.get("userId")));
    const canInvite = admin || (await friendsCanInvite(db));
    return c.json(invitesResponseSchema.parse({ invites: rows.map(admin ? toJson : toOwnJson), canInvite, maxPending: admin ? null : MAX_PENDING_INVITES }));
  });
  app.post("/", create);
  app.delete("/:id", remove);
  return app;
}

/** Admin-only routes. The caller's email must be in ADMIN_EMAILS. */
export function createAdminRoutes(db: AnyDb, access: Access) {
  const app = new Hono<Vars>();

  app.use("*", async (c, next) => {
    if (!access.isAdmin(c.get("email"))) return c.json({ error: "forbidden" }, 403);
    await next();
  });

  /** Everyone's invites. */
  app.get("/invites", async (c) => {
    const me = c.get("userId");
    const by = (r: Row) => (r.inviterEmail === null ? null : r.invitedBy === me ? "you" : displayName(r.inviterName, r.inviterEmail));
    const all = (await listInvites(db)).map((r) => ({ ...toJson(r), invitedBy: by(r) }));
    return c.json(allInvitesResponseSchema.parse({ invites: all, friendsCanInvite: await friendsCanInvite(db) }));
  });

  app.put("/invites/settings", async (c) => {
    const body = inviteSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const value = body.data.friendsCanInvite;
    await db
      .insert(appSettings)
      .values({ key: FRIENDS_CAN_INVITE, value })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    return c.json({ ok: true });
  });
  return app;
}
