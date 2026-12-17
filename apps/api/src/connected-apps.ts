import { schema } from "@liftlog/db";
import { connectedAppsResponseSchema } from "@liftlog/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AnyDb } from "./auth";

const { oauthConsent, oauthClient, oauthAccessToken, oauthRefreshToken } = schema;

/** Does the user still allow this client? Checked on every MCP request so a disconnect takes effect at once. */
export async function hasConsent(db: AnyDb, userId: string, clientId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .limit(1);
  return !!row;
}

export function createConnectedAppsRoutes(db: AnyDb) {
  const app = new Hono<{ Variables: { userId: string } }>();

  app.get("/", async (c) => {
    const rows = await db
      .select({ clientId: oauthConsent.clientId, name: oauthClient.name, scopes: oauthConsent.scopes, createdAt: oauthConsent.createdAt })
      .from(oauthConsent)
      .leftJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(eq(oauthConsent.userId, c.get("userId")))
      .orderBy(desc(oauthConsent.createdAt));
    return c.json(
      connectedAppsResponseSchema.parse({
        apps: rows.map((r) => ({ clientId: r.clientId, name: r.name ?? "Unknown app", scopes: r.scopes, connectedAt: r.createdAt.toISOString() })),
      }),
    );
  });

  /** Disconnect: remove consent and revoke every token the app holds for this user. */
  app.delete("/:clientId", async (c) => {
    const userId = c.get("userId");
    const clientId = c.req.param("clientId");
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)));
      await tx
        .update(oauthRefreshToken)
        .set({ revoked: now })
        .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId), isNull(oauthRefreshToken.revoked)));
      await tx
        .update(oauthAccessToken)
        .set({ revoked: now })
        .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId), isNull(oauthAccessToken.revoked)));
    });
    return c.json({ ok: true });
  });

  return app;
}
