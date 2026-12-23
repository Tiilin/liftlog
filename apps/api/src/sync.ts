import { schema } from "@liftlog/db";
import {
  SYNC_PAGE_SIZE,
  SYNC_TABLES,
  syncPullResponseSchema,
  syncPushRequestSchema,
  syncPushResponseSchema,
  type SyncChanges,
  type SyncTable,
} from "@liftlog/shared";
import { and, asc, eq, getTableColumns, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { toDbRow } from "./rows";
import { askAboutOwnWorkouts, createPartnerWorkouts, linkWorkouts } from "./partners";
import { noPush, type Push } from "./push";
import { displayName, loadShares, sharedExercises, sharedWith } from "./routine-shares";

/**
 * Sync API (SPEC: sync design).
 * - push: upsert rows, last-write-wins on the client's updatedAt, only for the
 *   signed-in user's rows (userId is forced to the session user).
 * - pull: rows whose server-assigned synced_at is after the cursor, plus the rows of routines
 *   friends share with the user (issue #81), which keep the owner's userId and are read-only.
 */

const TABLES = {
  routines: schema.routines,
  routineExercises: schema.routineExercises,
  routineExerciseTargets: schema.routineExerciseTargets,
  workouts: schema.workouts,
  workoutExercises: schema.workoutExercises,
  workoutSets: schema.workoutSets,
  exercisePrefs: schema.exercisePrefs,
  bodyWeights: schema.bodyWeights,
} satisfies Record<SyncTable, PgTable>;

/** Re-send the last few seconds on each pull so concurrent writes are never missed. */
const CURSOR_OVERLAP_MS = 10_000;

const toDb = (table: PgTable, row: Record<string, unknown>, userId: string) => ({ ...toDbRow(table, row), userId });

const fromDb = (row: Record<string, unknown>) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "syncedAt") continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
};

/**
 * Rows the user may pull from each table: their own, and for routine tables also the rows of
 * routines shared with them (accepted, open), written by the routine's owner.
 */
function visibleTo(name: SyncTable, userId: string): SQL {
  switch (name) {
    case "routines":
      return or(eq(schema.routines.userId, userId), sharedWith(userId, schema.routines.id, schema.routines.userId))!;
    case "routineExercises":
      return or(eq(schema.routineExercises.userId, userId), sharedWith(userId, schema.routineExercises.routineId, schema.routineExercises.userId))!;
    case "routineExerciseTargets": {
      const t = schema.routineExerciseTargets;
      const re = schema.routineExercises;
      return or(
        eq(t.userId, userId),
        sql`exists (select 1 from ${re} where ${re.id} = ${t.routineExerciseId} and ${re.userId} = ${t.userId} and ${sharedWith(userId, re.routineId, re.userId)})`,
      )!;
    }
    default:
      return eq(getTableColumns(TABLES[name]).userId!, userId);
  }
}

/** Child rows may only be added under the user's own routine or routine exercise, never under a shared one. */
const PARENTS: Partial<Record<SyncTable, { key: string; table: typeof schema.routines | typeof schema.routineExercises }>> = {
  routineExercises: { key: "routineId", table: schema.routines },
  routineExerciseTargets: { key: "routineExerciseId", table: schema.routineExercises },
};

export function createSyncRoutes(db: AnyDb, push: Push = noPush) {
  const app = new Hono<{ Variables: { userId: string; email: string; name: string } }>();

  app.post("/push", async (c) => {
    const userId = c.get("userId");
    const body = syncPushRequestSchema.safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "invalid", issues: body.error.issues.slice(0, 5) }, 400);

    let applied = 0;
    let skipped = 0;
    await db.transaction(async (tx) => {
      for (const name of SYNC_TABLES) {
        let rows = body.data.changes[name] as Record<string, unknown>[];
        if (!rows.length) continue;
        const parent = PARENTS[name];
        if (parent) {
          const ids = [...new Set(rows.map((r) => r[parent.key] as string))];
          const owned = new Set(
            (await tx.select({ id: parent.table.id }).from(parent.table).where(and(inArray(parent.table.id, ids), eq(parent.table.userId, userId)))).map((r) => r.id),
          );
          const allowed = rows.filter((r) => owned.has(r[parent.key] as string));
          skipped += rows.length - allowed.length;
          rows = allowed;
          if (!rows.length) continue;
        }
        const table = TABLES[name];
        const cols = getTableColumns(table);
        const set: Record<string, SQL> = {};
        for (const [key, col] of Object.entries(cols)) {
          if (key === "id" || key === "userId" || key === "createdAt") continue;
          set[key] = key === "syncedAt" ? sql`clock_timestamp()` : sql.raw(`excluded."${col.name}"`);
        }
        const values = rows.map((r) => ({ ...toDb(table, r, userId), syncedAt: sql`clock_timestamp()` }));
        const written = await tx
          .insert(table)
          .values(values as never)
          .onConflictDoUpdate({
            target: cols.id!,
            set,
            // Only newer versions, and never someone else's row.
            setWhere: and(
              sql`${table}.${sql.raw(`"${cols.updatedAt!.name}"`)} < excluded."${sql.raw(cols.updatedAt!.name)}"`,
              sql`${table}.${sql.raw(`"${cols.userId!.name}"`)} = excluded."${sql.raw(cols.userId!.name)}"`,
            ),
          })
          .returning({ id: cols.id! });
        applied += written.length;
        skipped += rows.length - written.length;
      }
    });
    const me = { userId, name: displayName(c.get("name"), c.get("email")) };
    // Workouts logged for a training partner too become the partner's own (issue #111). Tried again on the next push if it fails.
    if (!body.data.more) await createPartnerWorkouts(db, push, me).catch((err: unknown) => console.warn("creating partner workouts failed", err));
    const finished = body.data.changes.workouts.filter((w) => w.finishedAt && !w.deletedAt).map((w) => w.id);
    if (finished.length) await askAboutOwnWorkouts(db, userId, finished).catch((err: unknown) => console.warn("checking partner workouts failed", err));
    // Finished workouts with a training partner may now match the partner's (issue #82). Never fails the push.
    const tagged = body.data.changes.workouts.filter((w) => w.partnerUserId && w.finishedAt && !w.deletedAt).map((w) => w.id);
    if (tagged.length) {
      await linkWorkouts(db, push, me, tagged).catch((err: unknown) => console.warn("linking partner workouts failed", err));
    }
    return c.json(syncPushResponseSchema.parse({ applied, skipped, tables: [...SYNC_TABLES] }));
  });

  app.get("/pull", compress(), async (c) => {
    const userId = c.get("userId");
    const { since } = z.object({ since: z.iso.datetime().optional() }).parse(c.req.query());
    const started = Date.now();
    const sinceDate = since ? new Date(since) : null;

    const changes = {} as Record<SyncTable, unknown[]>;
    let more = false;
    let pageCursor: number | null = null;
    for (const name of SYNC_TABLES) {
      const table = TABLES[name];
      const cols = getTableColumns(table);
      const visible = visibleTo(name, userId);
      const where = sinceDate ? and(visible, gt(cols.syncedAt!, sinceDate)) : visible;
      const rows = (await db
        .select()
        .from(table as PgTable)
        .where(where)
        .orderBy(asc(cols.syncedAt!))
        .limit(SYNC_PAGE_SIZE)) as Record<string, unknown>[];
      changes[name] = rows.map(fromDb);
      if (rows.length === SYNC_PAGE_SIZE) {
        more = true;
        const last = (rows[rows.length - 1]!.syncedAt as Date).getTime();
        pageCursor = pageCursor === null ? last : Math.min(pageCursor, last);
      }
    }
    // Paging: continue from the earliest truncated table (others get re-sent, harmless).
    const cursor = new Date(more && pageCursor !== null ? pageCursor - 1 : started - CURSOR_OVERLAP_MS).toISOString();
    const { routineShares } = schema;
    const mine = or(eq(routineShares.ownerId, userId), eq(routineShares.friendId, userId));
    const [shares, exercises] = await Promise.all([
      loadShares(db, sinceDate ? and(mine, gt(routineShares.updatedAt, sinceDate)) : mine),
      sharedExercises(db, userId, sinceDate),
    ]);
    return c.json(syncPullResponseSchema.parse({ changes: changes as SyncChanges, cursor, more, shares, sharedExercises: exercises }));
  });

  return app;
}
