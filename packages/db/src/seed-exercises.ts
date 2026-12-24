import { count, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { FREE_EXERCISE_DB_URL, toCalisthenicsRows, toExerciseRows, toYogaRows } from "./exercise-import";
import { exercises } from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPgDb = PgDatabase<PgQueryResultHKT, any>;

export async function fetchLibraryRows(url = FREE_EXERCISE_DB_URL) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download exercises: ${res.status}`);
  return [...toExerciseRows(await res.json()), ...toYogaRows(), ...toCalisthenicsRows()];
}

/** Upsert library exercises. IDs are deterministic, so this is idempotent. */
export async function upsertLibraryExercises(db: AnyPgDb, rows: (typeof exercises.$inferInsert)[]) {
  const BATCH = 200;
  for (let i = 0; i < rows.length; i += BATCH) {
    await db
      .insert(exercises)
      .values(rows.slice(i, i + BATCH))
      .onConflictDoUpdate({
        target: exercises.id,
        set: {
          name: sql`excluded.name`,
          primaryMuscles: sql`excluded.primary_muscles`,
          secondaryMuscles: sql`excluded.secondary_muscles`,
          equipment: sql`excluded.equipment`,
          category: sql`excluded.category`,
          level: sql`excluded.level`,
          force: sql`excluded.force`,
          mechanic: sql`excluded.mechanic`,
          instructions: sql`excluded.instructions`,
          imagePaths: sql`excluded.image_paths`,
          trackingType: sql`excluded.tracking_type`,
          pregnancyFriendly: sql`excluded.pregnancy_friendly`,
          calisthenics: sql`excluded.calisthenics`,
          updatedAt: sql`now()`,
        },
      });
  }
  return rows.length;
}

export async function libraryExerciseCount(db: AnyPgDb): Promise<number> {
  const [row] = await db.select({ n: count() }).from(exercises).where(isNull(exercises.ownerId));
  return row?.n ?? 0;
}
