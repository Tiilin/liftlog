import { schema } from "@liftlog/db";
import { dayStreak, dayWodResponseSchema, type DayWodResult } from "@liftlog/shared";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { loadFriends } from "./partners";

const { profiles, userAvatars, workouts } = schema;

/**
 * Friends' results on the day's WOD (issue #203, SPEC: Workouts of the day). The only workouts read
 * are those done as the WOD of the day, and never from someone who doesn't share with friends.
 */
export function createWodRoutes(db: AnyDb) {
  const app = new Hono<{ Variables: { userId: string; email: string; name: string } }>();

  app.get("/days/:day", async (c) => {
    const day = z.iso.date().safeParse(c.req.param("day"));
    if (!day.success) return c.json({ error: "Invalid day" }, 400);
    const friends = await loadFriends(db, c.get("userId"));
    if (!friends.length) return c.json({ friends: [] });

    const wodDay = sql<string>`${workouts.wod}->>'day'`;
    const done = and(isNull(workouts.deletedAt), isNotNull(workouts.finishedAt), sql`jsonb_typeof(${workouts.wod}->'result') = 'object'`);
    const rows = await db
      .select({ userId: workouts.userId, wod: workouts.wod, avatarHash: userAvatars.hash })
      .from(workouts)
      .leftJoin(profiles, eq(profiles.userId, workouts.userId))
      .leftJoin(userAvatars, eq(userAvatars.userId, workouts.userId))
      .where(and(inArray(workouts.userId, friends.map((f) => f.userId)), done, eq(wodDay, day.data), or(isNull(profiles.shareProfile), eq(profiles.shareProfile, true))))
      .orderBy(desc(workouts.startedAt));
    // Did it twice: the latest counts, as in their own app.
    const latest = new Map([...rows].reverse().map((r) => [r.userId, r]));
    if (!latest.size) return c.json({ friends: [] });
    const days = await db.selectDistinct({ userId: workouts.userId, day: wodDay }).from(workouts).where(and(inArray(workouts.userId, [...latest.keys()]), done, isNotNull(wodDay)));

    const results = friends.flatMap((f): DayWodResult[] => {
      const r = latest.get(f.userId);
      if (!r?.wod?.result) return [];
      return [{ ...f, avatarHash: r.avatarHash, wod: { ...r.wod, result: r.wod.result }, streak: dayStreak(days.filter((d) => d.userId === f.userId).map((d) => d.day), day.data) }];
    });
    return c.json(dayWodResponseSchema.parse({ friends: results }));
  });

  return app;
}
