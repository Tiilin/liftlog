import { createFriendRoutes, createProfileRoutes } from "./social";
import { exerciseListResponseSchema, meResponseSchema, type Exercise } from "@liftlog/shared";
import { schema } from "@liftlog/db";
import { and, gt, isNull, or, eq, max, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { mcpResource, type AnyDb, type Auth } from "./auth";
import { buildMcpServer } from "./mcp/server";
import { createAccess, type Access } from "./access";
import { createAdminRoutes } from "./admin";
import { createConnectedAppsRoutes, hasConsent } from "./connected-apps";
import type { Mailer } from "./mailer";
import { createSyncRoutes } from "./sync";
import { avatarHash, createAvatarRoutes } from "./avatars";
import { createJobRoutes, createNotificationRoutes } from "./notifications";
import { noPush, type Push } from "./push";

type Vars = { userId: string; email: string; name: string };

export interface AppOptions {
  access?: Access;
  mailer?: Mailer;
  /** Public URL of the web app, used in invite emails. */
  appUrl?: string;
  push?: Push;
  /** Shared secret for `POST /api/jobs/notify` (the hourly GitHub Actions schedule). Unset = job disabled. */
  jobSecret?: string;
  /** Clock for scheduled jobs (tests). */
  now?: () => Date;
}

export function createApp(db: AnyDb, auth: Auth, opts: AppOptions = {}) {
  const access = opts.access ?? createAccess(db, {});
  const mailer = opts.mailer ?? { async sendMagicLink() {} };
  const appUrl = opts.appUrl ?? String(auth.options.baseURL);
  const push = opts.push ?? noPush;
  const app = new Hono<{ Variables: Vars }>().basePath("/api");

  app.get("/health", (c) => c.json({ ok: true }));

  // Scheduled jobs authenticate with a shared secret, not a session.
  app.route("/jobs", createJobRoutes(db, push, opts.jobSecret, opts.now));

  app.on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw));

  // MCP endpoint for Claude and other MCP clients. OAuth bearer tokens, not cookies.
  const resource = mcpResource(String(auth.options.baseURL));
  const mcpHandler = createMcpHandler((ctx) =>
    buildMcpServer(db, String(ctx.authInfo?.extra?.userId ?? ""), ctx.authInfo?.scopes ?? []),
  );
  const protectedMcp = requireMcpAuth(
    auth,
    async (req, claims) => {
      const clientId = String(claims.azp ?? claims.client_id ?? "");
      // Disconnected in the app → refuse at once, even if the JWT has not expired.
      if (!claims.sub || !(await hasConsent(db, claims.sub, clientId))) {
        return new Response(JSON.stringify({ error: "invalid_token", error_description: "Access was revoked" }), {
          status: 401,
          headers: {
            "content-type": "application/json",
            "www-authenticate": `Bearer error="invalid_token", resource_metadata="${new URL(resource).origin}/.well-known/oauth-protected-resource/api/mcp"`,
          },
        });
      }
      return mcpHandler.fetch(req, {
        authInfo: {
          token: "",
          clientId,
          scopes: String(claims.scope ?? "").split(" ").filter(Boolean),
          extra: { userId: claims.sub },
        },
      });
    },
    // Advertise both scopes in the 401 challenge: MCP clients (Claude) request exactly
    // what the challenge names, and the user picks on the consent page.
    { resource, requiredScopes: ["liftlog:read"], challengeScopes: ["liftlog:read", "liftlog:write"] },
  );
  app.all("/mcp", (c) => protectedMcp(c.req.raw));

  // Everything below requires a session.
  app.use("*", async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "unauthorized" }, 401);
    c.set("userId", session.user.id);
    c.set("email", session.user.email);
    c.set("name", session.user.name);
    await next();
  });

  app.get("/me", async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    return c.json(
      meResponseSchema.parse({
        id: session!.user.id,
        email: session!.user.email,
        name: session!.user.name,
        isAdmin: access.isAdmin(session!.user.email),
        avatarHash: await avatarHash(db, session!.user.id),
      }),
    );
  });

  /**
   * Library + the user's own custom exercises. Incremental via ?since=<ISO>.
   * Clients call this on first launch and then rarely (see SPEC: bandwidth rules).
   */
  app.get("/exercises", compress(), async (c) => {
    const query = z.object({ since: z.iso.datetime().optional() }).parse(c.req.query());
    const userId = c.get("userId");
    const e = schema.exercises;

    const visible = or(isNull(e.ownerId), eq(e.ownerId, userId))!;
    const where: SQL = query.since ? and(visible, gt(e.updatedAt, new Date(query.since)))! : visible;

    const [rows, [latest]] = await Promise.all([
      db.select().from(e).where(where),
      db.select({ v: max(e.updatedAt) }).from(e).where(visible),
    ]);

    const exercises: Exercise[] = rows
      .filter((r) => query.since || r.deletedAt === null)
      .map((r) => ({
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
        isCustom: r.isCustom,
        ownerId: r.ownerId,
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      }));

    const version = latest?.v ? latest.v.toISOString() : new Date(0).toISOString();
    return c.json(exerciseListResponseSchema.parse({ exercises, version }));
  });

  app.route("/", createAvatarRoutes(db));
  app.route("/sync", createSyncRoutes(db));
  app.route("/connected-apps", createConnectedAppsRoutes(db));
  app.route("/admin", createAdminRoutes(db, access, mailer, appUrl));
  app.route("/profile", createProfileRoutes(db));
  app.route("/friends", createFriendRoutes(db, push));
  app.route("/notifications", createNotificationRoutes(db, push));

  // OAuth/MCP discovery lives at the origin root (RFC 8414 / RFC 9728), outside /api.
  const root = new Hono();
  root.on(["GET", "HEAD"], "/.well-known/*", (c) => auth.handler(c.req.raw));
  root.route("/", app);
  return root;
}
