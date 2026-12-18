import { timingSafeEqual } from "node:crypto";
import { schema } from "@liftlog/db";
import {
  notificationSettingsSchema,
  notificationSettingsUpdateSchema,
  profileSummarySchema,
  pushConfigSchema,
  pushSubscriptionSchema,
  unsubscribeSchema,
  type NotificationSettings,
} from "@liftlog/shared";
import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AnyDb } from "./auth";
import { isNudgeTime, isSummaryTime, localClock, nudge, weeklySummary } from "./notify-rules";
import type { Push } from "./push";

const { profiles, pushSubscriptions } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };

const OFF: NotificationSettings = { friends: false, nudges: false, summary: false, timeZone: null };

/** Settings → Notifications: per-type preferences and this device's push subscription. */
export function createNotificationRoutes(db: AnyDb, push: Push) {
  const app = new Hono<Vars>();

  app.get("/config", (c) => c.json(pushConfigSchema.parse({ publicKey: push.publicKey })));

  async function read(userId: string): Promise<NotificationSettings> {
    const [row] = await db
      .select({ friends: profiles.notifyFriends, nudges: profiles.notifyNudges, summary: profiles.notifySummary, timeZone: profiles.timeZone })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    return row ?? OFF;
  }

  async function save(userId: string, patch: Partial<NotificationSettings>) {
    const set = {
      ...(patch.friends !== undefined && { notifyFriends: patch.friends }),
      ...(patch.nudges !== undefined && { notifyNudges: patch.nudges }),
      ...(patch.summary !== undefined && { notifySummary: patch.summary }),
      ...(patch.timeZone !== undefined && { timeZone: patch.timeZone }),
    };
    if (!Object.keys(set).length) return;
    await db.insert(profiles).values({ userId, ...set }).onConflictDoUpdate({ target: profiles.userId, set });
  }

  app.get("/settings", async (c) => c.json(notificationSettingsSchema.parse(await read(c.get("userId")))));

  app.put("/settings", async (c) => {
    const body = notificationSettingsUpdateSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid settings" }, 400);
    await save(c.get("userId"), body.data);
    return c.json(notificationSettingsSchema.parse(await read(c.get("userId"))));
  });

  /** Register this device. The same endpoint signed in as someone else moves to the new user. */
  app.post("/subscriptions", async (c) => {
    if (!push.publicKey) return c.json({ error: "Notifications aren't set up on the server" }, 503);
    const body = pushSubscriptionSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid subscription" }, 400);
    const userId = c.get("userId");
    const now = new Date();
    const values = { userId, endpoint: body.data.endpoint, p256dh: body.data.keys.p256dh, auth: body.data.keys.auth, updatedAt: now, deletedAt: null };
    await db.insert(pushSubscriptions).values(values).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
    if (body.data.timeZone) await save(userId, { timeZone: body.data.timeZone });
    return c.json({ ok: true }, 201);
  });

  app.delete("/subscriptions", async (c) => {
    const body = unsubscribeSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid request" }, 400);
    const now = new Date();
    await db
      .update(pushSubscriptions)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(pushSubscriptions.endpoint, body.data.endpoint), eq(pushSubscriptions.userId, c.get("userId"))));
    return c.json({ ok: true });
  });

  return app;
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * `POST /api/jobs/notify`, called hourly by a GitHub Actions schedule with the shared secret.
 * Sends nudges and the Friday summary to users whose local time is in the window. Each user is
 * "claimed" with a conditional update before sending, so overlapping or repeated runs send once.
 */
export function createJobRoutes(db: AnyDb, push: Push, secret: string | undefined, clock: () => Date = () => new Date()) {
  const app = new Hono();

  app.post("/notify", async (c) => {
    const auth = c.req.header("authorization") ?? "";
    if (!secret || !sameSecret(auth, `Bearer ${secret}`)) return c.json({ error: "unauthorized" }, 401);
    const now = clock();

    const withDevice = db.select({ id: pushSubscriptions.userId }).from(pushSubscriptions).where(isNull(pushSubscriptions.deletedAt));
    const rows = await db
      .select({
        userId: profiles.userId,
        nudges: profiles.notifyNudges,
        summary: profiles.notifySummary,
        timeZone: profiles.timeZone,
        data: profiles.summary,
        lastNudgeDay: profiles.lastNudgeDay,
        lastSummaryWeek: profiles.lastSummaryWeek,
      })
      .from(profiles)
      .where(
        and(
          or(eq(profiles.notifyNudges, true), eq(profiles.notifySummary, true)),
          isNotNull(profiles.timeZone),
          isNotNull(profiles.summary),
          inArray(profiles.userId, withDevice),
        ),
      );

    let nudges = 0;
    let summaries = 0;
    for (const row of rows) {
      const parsed = profileSummarySchema.safeParse(row.data);
      if (!parsed.success) continue;
      let clockNow;
      try {
        clockNow = localClock(row.timeZone!, now);
      } catch {
        continue;
      }

      if (row.summary && isSummaryTime(clockNow) && row.lastSummaryWeek !== clockNow.weekStart) {
        const claimed = await db
          .update(profiles)
          .set({ lastSummaryWeek: clockNow.weekStart })
          .where(and(eq(profiles.userId, row.userId), or(isNull(profiles.lastSummaryWeek), ne(profiles.lastSummaryWeek, clockNow.weekStart))))
          .returning({ id: profiles.userId });
        if (claimed.length && (await push.sendToUser(row.userId, weeklySummary(parsed.data, clockNow)))) summaries++;
        continue;
      }

      if (row.nudges && isNudgeTime(clockNow) && row.lastNudgeDay !== clockNow.day) {
        const payload = nudge(parsed.data, clockNow);
        if (!payload) continue;
        const claimed = await db
          .update(profiles)
          .set({ lastNudgeDay: clockNow.day })
          .where(and(eq(profiles.userId, row.userId), sql`${profiles.lastNudgeDay} is distinct from ${clockNow.day}`))
          .returning({ id: profiles.userId });
        if (claimed.length && (await push.sendToUser(row.userId, payload))) nudges++;
      }
    }
    return c.json({ checked: rows.length, nudges, summaries });
  });

  return app;
}
