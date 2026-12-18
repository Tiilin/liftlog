import { createHash } from "node:crypto";
import { schema } from "@liftlog/db";
import { AVATAR_MAX_BYTES, avatarHashSchema, avatarResponseSchema, sniffAvatarType } from "@liftlog/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AnyDb } from "./auth";

const { userAvatars } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };

export async function avatarHash(db: AnyDb, userId: string): Promise<string | null> {
  const [row] = await db.select({ hash: userAvatars.hash }).from(userAvatars).where(eq(userAvatars.userId, userId));
  return row?.hash ?? null;
}

/**
 * Profile pictures (issue #11). The body of `PUT /me/avatar` is the image itself, already cropped
 * and resized on the phone. The type is checked from the bytes, not the header.
 */
export function createAvatarRoutes(db: AnyDb) {
  const app = new Hono<Vars>();

  app.put(
    "/me/avatar",
    bodyLimit({ maxSize: AVATAR_MAX_BYTES, onError: (c) => c.json({ error: "Picture is too large" }, 413) }),
    async (c) => {
      const data = new Uint8Array(await c.req.arrayBuffer());
      if (data.length > AVATAR_MAX_BYTES) return c.json({ error: "Picture is too large" }, 413);
      const contentType = sniffAvatarType(data);
      if (!contentType) return c.json({ error: "Use a WebP or JPEG image" }, 415);
      const hash = createHash("sha256").update(data).digest("hex").slice(0, 16);
      const row = { contentType, data, hash, updatedAt: new Date() };
      await db
        .insert(userAvatars)
        .values({ userId: c.get("userId"), ...row })
        .onConflictDoUpdate({ target: userAvatars.userId, set: row });
      return c.json(avatarResponseSchema.parse({ avatarHash: hash }));
    },
  );

  app.delete("/me/avatar", async (c) => {
    await db.delete(userAvatars).where(eq(userAvatars.userId, c.get("userId")));
    return c.body(null, 204);
  });

  /**
   * One version of a user's picture. The URL changes with the picture, so it can be cached for a
   * year: each viewer downloads it about once (bandwidth rules). Signed-in users only.
   */
  app.get("/avatars/:userId/:hash", async (c) => {
    const hash = avatarHashSchema.safeParse(c.req.param("hash"));
    if (!hash.success) return c.json({ error: "not found" }, 404);
    const [row] = await db
      .select({ contentType: userAvatars.contentType, data: userAvatars.data })
      .from(userAvatars)
      .where(and(eq(userAvatars.userId, c.req.param("userId")), eq(userAvatars.hash, hash.data)));
    if (!row) return c.json({ error: "not found" }, 404);
    return c.body(new Uint8Array(row.data), 200, {
      "content-type": row.contentType,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    });
  });

  return app;
}
