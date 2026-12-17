import { schema } from "@liftlog/db";
import { createInviteRequestSchema, createInviteResponseSchema, invitesResponseSchema } from "@liftlog/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Access } from "./access";
import type { AnyDb } from "./auth";
import type { Mailer } from "./mailer";

const { invites, user } = schema;

/** Admin-only routes. The caller's email must be in ADMIN_EMAILS. */
export function createAdminRoutes(db: AnyDb, access: Access, mailer: Mailer, appUrl: string) {
  const app = new Hono<{ Variables: { userId: string; email: string; name: string } }>();

  app.use("*", async (c, next) => {
    if (!access.isAdmin(c.get("email"))) return c.json({ error: "forbidden" }, 403);
    await next();
  });

  const list = () =>
    db
      .select({ id: invites.id, email: invites.email, createdAt: invites.createdAt, joinedAt: user.createdAt })
      .from(invites)
      .leftJoin(user, sql`lower(${user.email}) = ${invites.email}`)
      .where(isNull(invites.revokedAt))
      .orderBy(desc(invites.createdAt));

  const toJson = (r: Awaited<ReturnType<typeof list>>[number]) => ({
    id: r.id,
    email: r.email,
    createdAt: r.createdAt.toISOString(),
    joinedAt: r.joinedAt ? r.joinedAt.toISOString() : null,
  });

  app.get("/invites", async (c) => c.json(invitesResponseSchema.parse({ invites: (await list()).map(toJson) })));

  app.post("/invites", async (c) => {
    const body = createInviteRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Enter a valid email address" }, 400);
    const email = body.data.email.trim().toLowerCase();

    // Re-inviting a removed address brings the invite back.
    await db
      .insert(invites)
      .values({ email, invitedBy: c.get("userId") })
      .onConflictDoUpdate({ target: invites.email, set: { revokedAt: null, invitedBy: c.get("userId"), createdAt: new Date() } });

    let emailed = false;
    try {
      emailed = (await mailer.sendInvite?.(email, c.get("name") || "A friend", appUrl)) ?? false;
    } catch (e) {
      console.error("Invite email failed", e);
    }
    const row = (await list()).find((r) => r.email === email)!;
    return c.json(createInviteResponseSchema.parse({ invite: toJson(row), emailed, appUrl }), 201);
  });

  /** Withdraw a pending invite. People who already joined keep their account. */
  app.delete("/invites/:id", async (c) => {
    await db.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.id, c.req.param("id")), isNull(invites.revokedAt)));
    return c.json({ ok: true });
  });

  return app;
}
