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
import { and, asc, eq, getTableColumns, gt, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import type { AnyDb } from "./auth";

/**
 * Sync API (SPEC: sync design).
 * - push: upsert rows, last-write-wins on the client's updatedAt, only for the
 *   signed-in user's rows (userId is forced to the session user).
 * - pull: rows whose server-assigned synced_at is after the cursor.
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

/** Timestamp columns per table, read from the Drizzle schema: their ISO strings become Dates on push. */
const DATE_FIELDS = Object.fromEntries(
  SYNC_TABLES.map((name): [SyncTable, ReadonlySet<string>] => [
    name,
    new Set(
      Object.entries(getTableColumns(TABLES[name]))
        .filter(([, col]) => col.dataType === "date")
        .map(([key]) => key),
    ),
  ]),
) as Record<SyncTable, ReadonlySet<string>>;
/** Re-send the last few seconds on each pull so concurrent writes are never missed. */
const CURSOR_OVERLAP_MS = 10_000;

const toDb = (row: Record<string, unknown>, userId: string, dates: ReadonlySet<string>) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = dates.has(k) && typeof v === "string" ? new Date(v) : v;
  out.userId = userId;
  return out;
};

const fromDb = (row: Record<string, unknown>) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "syncedAt") continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
};

export function createSyncRoutes(db: AnyDb) {
  const app = new Hono<{ Variables: { userId: string } }>();

  app.post("/push", async (c) => {
    const userId = c.get("userId");
    const body = syncPushRequestSchema.safeParse(await c.req.json());
    if (!body.success) return c.json({ error: "invalid", issues: body.error.issues.slice(0, 5) }, 400);

    let applied = 0;
    let skipped = 0;
    await db.transaction(async (tx) => {
      for (const name of SYNC_TABLES) {
        const rows = body.data.changes[name];
        if (!rows.length) continue;
        const table = TABLES[name];
        const cols = getTableColumns(table);
        const set: Record<string, SQL> = {};
        for (const [key, col] of Object.entries(cols)) {
          if (key === "id" || key === "userId" || key === "createdAt") continue;
          set[key] = key === "syncedAt" ? sql`clock_timestamp()` : sql.raw(`excluded."${col.name}"`);
        }
        const values = rows.map((r) => ({ ...toDb(r as Record<string, unknown>, userId, DATE_FIELDS[name]), syncedAt: sql`clock_timestamp()` }));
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
      const where = sinceDate
        ? and(eq(cols.userId!, userId), gt(cols.syncedAt!, sinceDate))
        : eq(cols.userId!, userId);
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
    return c.json(syncPullResponseSchema.parse({ changes: changes as SyncChanges, cursor, more }));
  });

  return app;
}
