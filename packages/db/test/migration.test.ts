import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, is, isNull, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER } from "../src/migrate";
import * as schema from "../src/schema";
import { libraryExerciseCount, upsertLibraryExercises } from "../src/seed-exercises";
import { CALISTHENICS_SLUGS } from "../src/calisthenics";
import { CROSSFIT_SLUGS } from "../src/crossfit";
import { uuidV5 } from "../src/uuid";
import { toActivityRows, toCalisthenicsRows, toExerciseRows, toCrossfitRows, toLibraryRows, toPausedRows, toYogaRows } from "../src/exercise-import";
import { PREGNANCY_FRIENDLY_LIBRARY } from "../src/pregnancy";
import { REPLACED_EXERCISES } from "../src/removed-exercises";

const sample = [
  {
    id: "Barbell_Squat",
    name: "Barbell Squat",
    force: "push",
    level: "beginner",
    mechanic: "compound",
    equipment: "barbell",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes"],
    instructions: ["Squat."],
    category: "strength",
    images: ["Barbell_Squat/0.jpg"],
  },
];

/** A copy of the migrations up to (not including) `tag`, to test one on a database that has data. */
function migrationsBefore(tag: string): string {
  const dir = mkdtempSync(join(tmpdir(), "liftlog-mig-"));
  cpSync(MIGRATIONS_FOLDER, dir, { recursive: true });
  const journalPath = join(dir, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  journal.entries = journal.entries.filter((e: { tag: string }) => e.tag < tag);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

/** The migration behind issue #210. */
const CLEANUP = "0037_library_cleanup";

/** Insert exercises into a database at an older migration, naming only columns that existed from the start. */
async function insertOldRows(db: PgliteDatabase<typeof schema>, rows: (typeof schema.exercises.$inferInsert)[], updatedAt: Date) {
  for (const r of rows) {
    await db.execute(sql`insert into exercises (id, slug, name, category, tracking_type, is_custom, owner_id, updated_at)
      values (${r.id}, ${r.slug}, ${r.name}, ${r.category}, ${r.trackingType}, ${r.isCustom ?? false}, ${r.ownerId ?? null}, ${updatedAt.toISOString()})`);
  }
}

describe("migrations", () => {
  it("apply cleanly and support idempotent seeding", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const rows = toExerciseRows(sample);
    await upsertLibraryExercises(db, rows);
    await upsertLibraryExercises(db, rows);
    expect(await libraryExerciseCount(db)).toBe(1);

    await db.insert(schema.user).values({ id: "u1", name: "Tim", email: "t@x.se" });
    const routineId = crypto.randomUUID();
    await db.insert(schema.routines).values({ id: routineId, userId: "u1", name: "Legs", variantsEnabled: true });
    const reId = crypto.randomUUID();
    await db.insert(schema.routineExercises).values({ id: reId, userId: "u1", routineId, exerciseId: rows[0]!.id, position: 0 });
    await db.insert(schema.routineExerciseTargets).values([
      { id: crypto.randomUUID(), userId: "u1", routineExerciseId: reId, variant: "heavy", targetSets: 5, targetReps: 5, targetWeightKg: 100 },
      { id: crypto.randomUUID(), userId: "u1", routineExerciseId: reId, variant: "light", targetSets: 3, targetReps: 10, targetWeightKg: 75 },
    ]);
    const targets = await db.select().from(schema.routineExerciseTargets).where(eq(schema.routineExerciseTargets.routineExerciseId, reId));
    expect(targets).toHaveLength(2);
  }, 30_000);

  it("0009 corrects old library defaults and leaves custom exercises alone", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const record = (id: string, name: string, category: string, equipment: string) => ({
      ...sample[0]!,
      id,
      name,
      category,
      equipment,
      images: [],
    });
    const rows = toExerciseRows([
      record("Hang_Clean", "Hang Clean", "olympic weightlifting", "barbell"),
      record("Muscle_Up", "Muscle Up", "strength", "other"),
      record("Stairmaster", "Stairmaster", "cardio", "machine"),
    ]);
    // As imported with the old rule
    const old: Record<string, (typeof rows)[number]["trackingType"]> = {
      Hang_Clean: "duration",
      Muscle_Up: "weight_reps",
      Stairmaster: "distance_duration",
    };
    const past = new Date("2026-01-01T00:00:00Z");
    await upsertLibraryExercises(db, rows.map((r) => ({ ...r, trackingType: old[r.slug]! })));
    await db.update(schema.exercises).set({ updatedAt: past });
    await db.insert(schema.user).values({ id: "u1", name: "Tim", email: "t@x.se" });
    const customId = crypto.randomUUID();
    await db.insert(schema.exercises).values({ ...rows[1]!, id: customId, isCustom: true, ownerId: "u1", trackingType: "weight_reps" });

    const sql = readFileSync(join(MIGRATIONS_FOLDER, "0009_fix_tracking_defaults.sql"), "utf8");
    await db.$client.exec(sql);

    const library = await db.select().from(schema.exercises).where(isNull(schema.exercises.ownerId));
    for (const r of library) {
      expect(r.trackingType).toBe(rows.find((x) => x.slug === r.slug)!.trackingType);
      expect(r.updatedAt.getTime()).toBeGreaterThan(past.getTime());
    }
    const [custom] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, customId));
    expect(custom?.trackingType).toBe("weight_reps");
  }, 30_000);

  it("0010 adds the yoga poses and pregnancy flags to an existing library", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    // On a fresh database the migration inserts nothing, so the release step still seeds.
    expect(await libraryExerciseCount(db)).toBe(0);

    const flagged = PREGNANCY_FRIENDLY_LIBRARY.filter((id) => id !== "Dumbbell_Shoulder_Press") /* on the list since the library clean-up */.map((id) => ({ ...sample[0]!, id, name: id.replace(/_/g, " ") }));
    const rows = toExerciseRows([...sample, ...flagged]);
    // As in prod before 0010: library imported without flags or yoga
    const past = new Date("2026-01-01T00:00:00Z");
    await upsertLibraryExercises(db, rows.map((r) => ({ ...r, pregnancyFriendly: false })));
    await db.update(schema.exercises).set({ updatedAt: past });
    await db.insert(schema.user).values({ id: "u1", name: "Tim", email: "t@x.se" });
    const customId = crypto.randomUUID();
    await db.insert(schema.exercises).values({ ...rows[1]!, id: customId, isCustom: true, ownerId: "u1", pregnancyFriendly: false });

    // Re-run the data part (everything after the ALTER TABLE)
    const sql = readFileSync(join(MIGRATIONS_FOLDER, "0010_yoga_pregnancy.sql"), "utf8").split("--> statement-breakpoint").slice(1).join(";\n");
    await db.$client.exec(sql);
    await db.$client.exec(sql); // idempotent

    const library = await db.select().from(schema.exercises).where(isNull(schema.exercises.ownerId));
    const yoga = toYogaRows();
    expect(library).toHaveLength(rows.length + yoga.length);
    for (const r of [...rows, ...yoga]) {
      const got = library.find((x) => x.id === r.id)!;
      expect(got, r.slug).toBeDefined();
      expect(got.pregnancyFriendly, r.slug).toBe(r.pregnancyFriendly);
      if (r.pregnancyFriendly) expect(got.updatedAt.getTime()).toBeGreaterThan(past.getTime());
    }
    for (const r of yoga) {
      const got = library.find((x) => x.id === r.id)!;
      expect({ ...got, createdAt: undefined, updatedAt: undefined, deletedAt: undefined }).toMatchObject({ ...r, imagePaths: [], calisthenics: false, createdAt: undefined }); // calisthenics in 0022
    }
    expect(library.find((x) => x.slug === "Barbell_Squat")?.updatedAt.getTime()).toBe(past.getTime());
    const [custom] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, customId));
    expect(custom?.pregnancyFriendly).toBe(false);
  }, 30_000);

  it("seeds yoga poses with the library", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await upsertLibraryExercises(db, [...toExerciseRows(sample), ...toYogaRows()]);
    const yoga = await db.select().from(schema.exercises).where(eq(schema.exercises.category, "yoga"));
    expect(yoga.length).toBeGreaterThan(40);
    expect(yoga.every((e) => e.trackingType === "duration")).toBe(true);
    expect(yoga.find((e) => e.slug === "Yoga_Warrior_II")).toMatchObject({ name: "Warrior II (Virabhadrasana II)", pregnancyFriendly: true });
    expect(yoga.find((e) => e.slug === "Yoga_Handstand")?.pregnancyFriendly).toBe(false);
  }, 30_000);

  it("0035 empties the pictures of the yoga poses, and only those", async () => {
    const pg = new PGlite();
    const db = drizzle(pg, { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0035") });
    const past = new Date("2026-01-01T00:00:00Z");
    const pictures: Record<string, string[]> = { Yoga_Tree_Pose: ["data:image/png;base64,AAAA"], Yoga_Warrior_II: ["yoga/Yoga_Warrior_II.svg"] };
    await upsertLibraryExercises(db, [...toExerciseRows(sample), ...toYogaRows().map((r) => ({ ...r, imagePaths: pictures[r.slug] ?? [] }))]);
    await db.update(schema.exercises).set({ updatedAt: past });
    const photos = async () => (await db.select().from(schema.exercises)).filter((e) => e.category !== "yoga" && !/_Skiing$|^Paused_/.test(e.slug)).map((e) => [e.slug, e.imagePaths, e.updatedAt]);
    const before = await photos();

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const yoga = await db.select().from(schema.exercises).where(eq(schema.exercises.category, "yoga"));
    expect(yoga.flatMap((e) => e.imagePaths)).toEqual([]);
    // Phones pull the rows that changed, and no others.
    expect(yoga.filter((e) => e.updatedAt > past).map((e) => e.slug).sort()).toEqual(Object.keys(pictures).sort());
    expect(await photos()).toEqual(before);
  }, 30_000);

  it("0022 adds the missing calisthenics exercises and flags the existing ones", async () => {
    const fresh = drizzle(new PGlite(), { schema });
    await migrate(fresh, { migrationsFolder: MIGRATIONS_FOLDER });
    // On a fresh database the migration inserts nothing, so the release step still seeds.
    expect(await libraryExerciseCount(fresh)).toBe(0);

    // As in prod: the library is there before the column exists.
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0022") });
    const yoga = toYogaRows();
    const poses = new Set(yoga.map((r) => r.slug));
    const flagged = [...CALISTHENICS_SLUGS].filter((slug) => !poses.has(slug)).map((id) => ({ ...sample[0]!, id, name: id.replace(/_/g, " ") }));
    const old = [...toExerciseRows([...sample, ...flagged]), ...yoga];
    const past = new Date("2026-01-01T00:00:00Z");
    await insertOldRows(db, old, past);
    await db.insert(schema.user).values({ id: "u1", name: "Tim", email: "t@x.se" });
    const customId = crypto.randomUUID();
    await insertOldRows(db, [{ ...old[1]!, id: customId, isCustom: true, ownerId: "u1" }], past);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const added = toCalisthenicsRows();
    const library = await db.select().from(schema.exercises).where(isNull(schema.exercises.ownerId));
    // 0025 adds the outdoor activities after it, 0031 the CrossFit exercises, 0045 the paused lifts.
    expect(library).toHaveLength(old.length + added.length + toActivityRows().length + toCrossfitRows().length + toPausedRows().length);
    for (const r of old) {
      const got = library.find((x) => x.id === r.id)!;
      expect(got.calisthenics, r.slug).toBe(CALISTHENICS_SLUGS.has(r.slug));
      // Only changed rows are pulled by clients. 0031 flags the CrossFit ones after it.
      expect(got.updatedAt.getTime() > past.getTime(), r.slug).toBe(got.calisthenics || got.crossfit);
    }
    for (const r of added) expect(library.find((x) => x.id === r.id), r.slug).toMatchObject(r);
    const [custom] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, customId));
    expect(custom?.calisthenics).toBe(false);
  }, 30_000);

  it("0025 adds outdoor running, walking and mountain biking", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0025") });
    const old = toExerciseRows([{ ...sample[0]!, id: "Leg_Press", name: "Leg Press" }]);
    const past = new Date("2026-01-01T00:00:00Z");
    await insertOldRows(db, old, past);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const library = await db.select().from(schema.exercises);
    // 0030 adds the swims, 0031 the CrossFit exercises, 0043 the skiing, 0045 the paused lifts.
    expect(library).toHaveLength(old.length + toActivityRows().length + toCrossfitRows().length + toPausedRows().length);
    for (const r of toActivityRows()) expect(r.id).toBe(uuidV5(r.slug));
    for (const r of toActivityRows()) expect(library.find((x) => x.id === r.id), r.slug).toMatchObject(r);
    // Only the new rows are pulled by clients.
    expect(library.find((x) => x.slug === "Leg_Press")!.updatedAt.getTime()).toBe(past.getTime());
  }, 30_000);

  it("0030 adds the swims, and nothing to an empty library", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0030") });
    const past = new Date("2026-01-01T00:00:00Z");
    await insertOldRows(db, toExerciseRows(sample), past);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const after = await db.select().from(schema.exercises);
    const swims = toActivityRows().filter((r) => r.slug.startsWith("Swimming_"));
    expect(after).toHaveLength(1 + 2 + toCrossfitRows().length + 2 + toPausedRows().length); // 0031 adds those, 0043 the skiing, 0045 the paused lifts
    for (const r of swims) expect(after.find((x) => x.id === r.id), r.slug).toMatchObject(r);

    const empty = drizzle(new PGlite(), { schema });
    await migrate(empty, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await empty.select().from(schema.exercises)).toHaveLength(0);
  }, 30_000);

  it("0031 adds the missing CrossFit exercises and flags the existing ones", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0031") });
    const ours = [...toCalisthenicsRows(), ...toActivityRows()];
    const known = new Set(ours.map((r) => r.slug));
    const flagged = [...CROSSFIT_SLUGS].filter((slug) => !known.has(slug)).map((id) => ({ ...sample[0]!, id, name: id.replace(/_/g, " ") }));
    const old = [...toExerciseRows([{ ...sample[0]!, id: "Leg_Press", name: "Leg Press" }, ...flagged]), ...ours];
    const past = new Date("2026-01-01T00:00:00Z");
    await insertOldRows(db, old, past);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const added = toCrossfitRows();
    expect(added).toHaveLength(12);
    const library = await db.select().from(schema.exercises);
    expect(library).toHaveLength(old.length + added.length + toPausedRows().length); // 0045 adds those
    expect(library.filter((r) => r.crossfit)).toHaveLength(CROSSFIT_SLUGS.size + added.length);
    for (const r of old) {
      const got = library.find((x) => x.id === r.id)!;
      expect(got.crossfit, r.slug).toBe(CROSSFIT_SLUGS.has(r.slug));
      // Only changed rows are pulled by clients.
      expect(got.updatedAt.getTime() > past.getTime(), r.slug).toBe(got.crossfit);
    }
    for (const r of added) expect(library.find((x) => x.id === r.id), r.slug).toMatchObject(r);

    const empty = drizzle(new PGlite(), { schema });
    await migrate(empty, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await libraryExerciseCount(empty)).toBe(0);
  }, 30_000);

  it("0043 adds cross-country and roller skiing, and nothing to an empty library", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0043") });
    const past = new Date("2026-01-01T00:00:00Z");
    const old = toExerciseRows(sample);
    await insertOldRows(db, old, past);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const after = await db.select().from(schema.exercises);
    const skis = toActivityRows().filter((r) => r.slug.endsWith("_Skiing"));
    expect(skis).toHaveLength(2);
    expect(after).toHaveLength(old.length + 2 + toPausedRows().length); // 0045 adds those
    for (const r of skis) expect(after.find((x) => x.id === r.id), r.slug).toMatchObject(r);
    for (const r of old) expect(after.find((x) => x.id === r.id)!.updatedAt.getTime(), r.slug).toBe(past.getTime());

    const empty = drizzle(new PGlite(), { schema });
    await migrate(empty, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await libraryExerciseCount(empty)).toBe(0);
  }, 30_000);

  it("0045 adds the paused lifts, and nothing to an empty library", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0045") });
    const past = new Date("2026-01-01T00:00:00Z");
    const old = toExerciseRows(sample);
    await insertOldRows(db, old, past);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const after = await db.select().from(schema.exercises);
    expect(after).toHaveLength(old.length + 2);
    for (const r of toPausedRows()) expect(after.find((x) => x.id === r.id), r.slug).toMatchObject(r);
    for (const r of old) expect(after.find((x) => x.id === r.id)!.updatedAt.getTime(), r.slug).toBe(past.getTime());

    const empty = drizzle(new PGlite(), { schema });
    await migrate(empty, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await libraryExerciseCount(empty)).toBe(0);
  }, 30_000);

  it("seeds an exercise once when free-exercise-db has one of our own too", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await upsertLibraryExercises(db, toLibraryRows([...sample, { ...sample[0]!, id: "Running_Outdoor", name: "Theirs", category: "cardio" }]));
    const rows = await db.select().from(schema.exercises).where(eq(schema.exercises.slug, "Running_Outdoor"));
    expect(rows).toMatchObject(toActivityRows().filter((r) => r.slug === "Running_Outdoor"));
  }, 30_000);

  it("the library clean-up moves what users have and removes the duplicates", async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore(CLEANUP) });
    const slugs = [...new Set([...Object.keys(REPLACED_EXERCISES), ...Object.values(REPLACED_EXERCISES), "Barbell_Squat"])];
    const rows = toExerciseRows(slugs.map((id) => ({ ...sample[0]!, id, name: id })));
    const past = new Date("2026-01-01T00:00:00Z");
    await db.insert(schema.exercises).values(rows.map((r) => ({ ...r, updatedAt: past })));
    await db.insert(schema.user).values([{ id: "u1", name: "Tim", email: "t@x.se" }, { id: "u2", name: "Bo", email: "b@x.se" }]);
    const id = (slug: string) => rows.find((r) => r.slug === slug)!.id;
    const stamps = { createdAt: past, updatedAt: past, syncedAt: past };
    const [workoutId, routineId, moved, untouched] = [1, 2, 3, 4].map(() => crypto.randomUUID()) as [string, string, string, string];
    // An own exercise with the slug of a duplicate isn't part of the library.
    const own = crypto.randomUUID();
    await db.insert(schema.exercises).values({ ...rows.find((r) => r.slug === "Neck_Press")!, id: own, isCustom: true, ownerId: "u1", updatedAt: past });

    // By hand: the schema has columns from later migrations.
    await db.execute(sql`insert into workouts (id, user_id, started_at, created_at, updated_at, synced_at) values (${workoutId}, 'u1', ${past.toISOString()}, ${past.toISOString()}, ${past.toISOString()}, ${past.toISOString()})`);
    const at = past.toISOString();
    const didExercise = (rowId: string, slug: string, position: number) =>
      db.execute(sql`insert into workout_exercises (id, user_id, workout_id, exercise_id, position, created_at, updated_at, synced_at) values (${rowId}, 'u1', ${workoutId}, ${id(slug)}, ${position}, ${at}, ${at}, ${at})`);
    await didExercise(moved, "Seated_Dumbbell_Press", 0);
    await didExercise(untouched, "Barbell_Squat", 1);
    await db.execute(sql`insert into routines (id, user_id, name, created_at, updated_at, synced_at) values (${routineId}, 'u1', 'Push', ${at}, ${at}, ${at})`);
    await db.execute(sql`insert into routine_exercises (id, user_id, routine_id, exercise_id, position, created_at, updated_at, synced_at) values (${crypto.randomUUID()}, 'u1', ${routineId}, ${id("Rope_Crunch")}, 0, ${at}, ${at}, ${at})`);
    const goal = (userId: string, slug: string, kg: number) =>
      db.execute(sql`insert into exercise_goals (id, user_id, exercise_id, pace, kg, start_kg, started_at, created_at, updated_at, synced_at) values (${crypto.randomUUID()}, ${userId}, ${id(slug)}, 'steady', ${kg}, 10, ${past.toISOString()}, ${past.toISOString()}, ${past.toISOString()}, ${past.toISOString()})`);
    // u1 has a goal on both, u2 only on the one that goes.
    await goal("u1", "Neck_Press", 50);
    await goal("u1", "Barbell_Guillotine_Bench_Press", 60);
    await goal("u2", "Neck_Press", 70);
    await db.insert(schema.exercisePrefs).values({ id: crypto.randomUUID(), userId: "u1", exerciseId: id("Step_Mill"), trackingType: "distance_duration", ...stamps });

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const wes = await db.select().from(schema.workoutExercises);
    const we = wes.find((r) => r.id === moved)!;
    expect(we.exerciseId).toBe(id("Dumbbell_Shoulder_Press"));
    // Phones pull what has a newer synced_at, and keep the newer updated_at.
    expect(Math.min(we.syncedAt.getTime(), we.updatedAt.getTime())).toBeGreaterThan(past.getTime());
    expect(wes.find((r) => r.id === untouched)).toMatchObject({ exerciseId: id("Barbell_Squat"), syncedAt: past, updatedAt: past });
    expect((await db.select().from(schema.routineExercises))[0]!.exerciseId).toBe(id("Cable_Crunch"));
    const goals = (await db.select().from(schema.exerciseGoals)).filter((g) => !g.deletedAt);
    expect(goals.map((g) => [g.userId, g.exerciseId, g.kg]).sort()).toEqual([["u1", id("Barbell_Guillotine_Bench_Press"), 60], ["u2", id("Barbell_Guillotine_Bench_Press"), 70]]);
    expect((await db.select().from(schema.exercisePrefs))[0]).toMatchObject({ exerciseId: id("Stairmaster"), trackingType: "distance_duration", deletedAt: null });

    const after = await db.select().from(schema.exercises);
    expect(after.filter((e) => e.deletedAt).map((e) => e.slug).sort()).toEqual(Object.keys(REPLACED_EXERCISES).sort());
    expect(after.find((e) => e.id === own)).toMatchObject({ deletedAt: null, updatedAt: past });
    expect(after.find((e) => e.slug === "Dumbbell_Shoulder_Press")?.pregnancyFriendly).toBe(true);
    expect(after.find((e) => e.slug === "Barbell_Squat")?.updatedAt).toEqual(past);
  }, 30_000);

  it("a fresh library lacks the removed exercises, and none of our lists name them", () => {
    const record = (id: string) => ({ ...sample[0]!, id, name: id });
    const slugs = toLibraryRows([...Object.keys(REPLACED_EXERCISES), ...Object.values(REPLACED_EXERCISES)].map(record)).map((r) => r.slug);
    for (const [gone, stays] of Object.entries(REPLACED_EXERCISES)) {
      expect(slugs).not.toContain(gone);
      expect(slugs).toContain(stays);
    }
    const listed = [...CALISTHENICS_SLUGS, ...CROSSFIT_SLUGS, ...PREGNANCY_FRIENDLY_LIBRARY];
    expect(listed.filter((slug) => slug in REPLACED_EXERCISES)).toEqual([]);
    // The app's own lists name exercises by slug too.
    for (const file of ["apps/web/src/data/programs.ts", "apps/web/src/data/wods.ts", "apps/web/src/data/daily-wod.ts", "apps/web/src/import/hevy-aliases.ts", "packages/shared/src/garmin.ts"]) {
      const code = readFileSync(join(import.meta.dirname, "../../..", file), "utf8");
      expect(Object.keys(REPLACED_EXERCISES).filter((slug) => code.includes(`"${slug}"`)), file).toEqual([]);
    }
  });

  it("0014 adds weight_distance on an existing database and moves carries to it", async () => {
    // Migrate up to 0013 first, as prod is: a type created earlier can't use a value
    // added in the same transaction, which a fresh database would never show.
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0014") });

    const record = (id: string, name: string, category: string) => ({ ...sample[0]!, id, name, category, equipment: "other", images: [] });
    const rows = toExerciseRows([record("Farmers_Walk", "Farmer's Walk", "strongman"), record("Prowler_Sprint", "Prowler Sprint", "cardio"), record("Sled_Row", "Sled Row", "strongman")]);
    const old: Record<string, "weight_reps" | "distance_duration"> = { Farmers_Walk: "weight_reps", Prowler_Sprint: "distance_duration", Sled_Row: "weight_reps" };
    const past = new Date("2026-01-01T00:00:00Z");
    await insertOldRows(db, rows.map((r) => ({ ...r, trackingType: old[r.slug]! })), past);
    await db.insert(schema.user).values({ id: "u1", name: "Tim", email: "t@x.se" });
    const customId = crypto.randomUUID();
    await insertOldRows(db, [{ ...rows[0]!, id: customId, isCustom: true, ownerId: "u1", trackingType: "weight_reps" }], past);
    const farmer = rows.find((r) => r.slug === "Farmers_Walk")!;
    await db.insert(schema.exercisePrefs).values({ id: crypto.randomUUID(), userId: "u1", exerciseId: farmer.id, trackingType: "duration" });

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const library = await db.select().from(schema.exercises).where(isNull(schema.exercises.ownerId));
    // Later migrations add exercises of their own (0022).
    for (const r of library.filter((x) => rows.some((y) => y.id === x.id))) {
      if (r.slug === "Sled_Row") {
        expect(r.trackingType).toBe("weight_reps");
        expect(r.updatedAt.getTime()).toBe(past.getTime());
      } else {
        expect(r.trackingType).toBe("weight_distance");
        expect(r.trackingType).toBe(rows.find((x) => x.slug === r.slug)!.trackingType);
        expect(r.updatedAt.getTime()).toBeGreaterThan(past.getTime());
      }
    }
    const [custom] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, customId));
    expect(custom?.trackingType).toBe("weight_reps");
    const [pref] = await db.select().from(schema.exercisePrefs);
    expect(pref?.trackingType).toBe("duration");
    // The column default survives the rebuilt type
    const id = crypto.randomUUID();
    await db.insert(schema.exercises).values({ ...rows[2]!, id, slug: "x", isCustom: true, ownerId: "u1", trackingType: undefined });
    const [x] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, id));
    expect(x?.trackingType).toBe("weight_reps");
  }, 30_000);

  it("0018 answers the questions of workouts the server created before issue #116", async () => {
    const pg = new PGlite();
    const db = drizzle(pg, { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0018") });
    await db.insert(schema.user).values([
      { id: "u1", name: "Tim", email: "t@x.se" },
      { id: "u2", name: "Anna", email: "a@x.se" },
    ]);
    const [created, open, answered, copy] = Array.from({ length: 4 }, () => crypto.randomUUID()) as [string, string, string, string];
    // Raw SQL: schema.ts has columns that came later.
    for (const id of [created, open, answered, copy]) await pg.query(`INSERT INTO workouts (id, user_id, started_at) VALUES ($1, $2, now())`, [id, id === copy ? "u2" : "u1"]);
    await pg.query(
      `INSERT INTO partner_logged_workouts (workout_id, partner_id, partner_workout_id, asked_at, answer)
       VALUES ($1, 'u2', $4, NULL, NULL), ($2, 'u2', NULL, now(), NULL), ($3, 'u2', $4, now(), 'both')`,
      [created, open, answered, copy],
    );

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const rows = await db.select().from(schema.partnerLoggedWorkouts);
    expect(new Map(rows.map((r) => [r.workoutId, r.answer]))).toEqual(new Map([[created, "theirs"], [open, null], [answered, "both"]]));
  }, 30_000);

  it("lets a workout with one friend have several, and keeps what is there", async () => {
    const pg = new PGlite();
    const db = drizzle(pg, { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0021") });
    await db.insert(schema.user).values(["tim", "anna", "bo"].map((id) => ({ id, name: id, email: `${id}@x.se` })));
    const [tims, annas, bos] = Array.from({ length: 3 }, () => crypto.randomUUID()) as [string, string, string];
    for (const [id, owner, partner] of [[tims, "tim", "anna"], [annas, "anna", "tim"], [bos, "bo", "tim"]] as const) {
      await pg.query(`INSERT INTO workouts (id, user_id, started_at, partner_user_id, partner_name, log_for_partner) VALUES ($1, $2, now(), $3, $3, true)`, [id, owner, partner]);
    }
    await pg.query(`INSERT INTO partner_logged_workouts (workout_id, partner_id, asked_at, answer) VALUES ($1, 'anna', now(), 'theirs')`, [tims]);
    await pg.query(`INSERT INTO partner_sessions (workout_a_id, workout_b_id) VALUES ($1, $2)`, [annas, tims]);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const [workout] = await db.select().from(schema.workouts).where(eq(schema.workouts.id, tims));
    expect(workout).toMatchObject({ morePartners: [{ userId: "anna", name: "anna", log: true }] });
    await db.insert(schema.partnerLoggedWorkouts).values({ workoutId: tims, partnerId: "bo", askedAt: new Date() });
    await expect(db.insert(schema.partnerLoggedWorkouts).values({ workoutId: tims, partnerId: "anna" })).rejects.toThrow();
    await db.insert(schema.partnerSessions).values({ workoutAId: bos, workoutBId: tims });
    await expect(db.insert(schema.partnerSessions).values({ workoutAId: annas, workoutBId: tims })).rejects.toThrow();
    expect((await db.select().from(schema.partnerLoggedWorkouts)).map((r) => [r.partnerId, r.answer])).toEqual([["anna", "theirs"], ["bo", null]]);
  }, 30_000);

  it("0040 moves the first friend in with the others, and touches nothing else", async () => {
    const pg = new PGlite();
    const db = drizzle(pg, { schema });
    await migrate(db, { migrationsFolder: migrationsBefore("0040") });
    await db.insert(schema.user).values({ id: "tim", name: "Tim", email: "t@x.se" });
    await upsertLibraryExercises(db, toExerciseRows(sample));
    const [squat] = await db.select().from(schema.exercises).where(eq(schema.exercises.slug, "Barbell_Squat"));
    const past = "2026-01-01T00:00:00Z";
    const bo = { userId: "bo", name: "Bo", log: true };
    /** A workout with these partner columns, and one set. Returns both ids. */
    const add = async (friend: [string | null, string | null, boolean | null, object[] | null], numbers: [number | null, number | null, object | null]) => {
      const [w, we, s] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
      await pg.query(`INSERT INTO workouts (id, user_id, started_at, partner_user_id, partner_name, log_for_partner, more_partners, updated_at, synced_at) VALUES ($1, 'tim', $6, $2, $3, $4, $5, $6, $6)`, [w, friend[0], friend[1], friend[2], friend[3] && JSON.stringify(friend[3]), past]);
      await pg.query(`INSERT INTO workout_exercises (id, user_id, workout_id, exercise_id, position) VALUES ($1, 'tim', $2, $3, 0)`, [we, w, squat!.id]);
      await pg.query(`INSERT INTO workout_sets (id, user_id, workout_exercise_id, position, partner_weight_kg, partner_reps, more_partner_sets, updated_at, synced_at) VALUES ($1, 'tim', $2, 0, $3, $4, $5, $6, $6)`, [s, we, numbers[0], numbers[1], numbers[2] && JSON.stringify(numbers[2]), past]);
      return { w, s };
    };
    const several = await add(["anna", "Anna", true, [bo]], [42.1, 10, { bo: { weightKg: 50, reps: 8 } }]);
    const one = await add(["anna", "Anna", null, null], [null, null, null]);
    // An app from before #132 could leave the same friend in both places.
    const twice = await add(["bo", "Bo", false, [bo]], [null, 5, null]);
    const alone = await add([null, null, null, null], [null, null, null]);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const workouts = new Map((await db.select().from(schema.workouts)).map((x) => [x.id, x]));
    const sets = new Map((await db.select().from(schema.workoutSets)).map((x) => [x.id, x]));
    expect(workouts.get(several.w)?.morePartners).toEqual([{ userId: "anna", name: "Anna", log: true }, bo]);
    expect(sets.get(several.s)?.morePartnerSets).toEqual({ anna: { weightKg: 42.1, reps: 10 }, bo: { weightKg: 50, reps: 8 } });
    expect(workouts.get(one.w)?.morePartners).toEqual([{ userId: "anna", name: "Anna" }]);
    expect(sets.get(one.s)?.morePartnerSets).toBeNull();
    expect(workouts.get(twice.w)?.morePartners).toEqual([{ userId: "bo", name: "Bo" }]);
    expect(sets.get(twice.s)?.morePartnerSets).toEqual({ bo: { weightKg: null, reps: 5 } });
    expect(workouts.get(alone.w)?.morePartners).toBeNull();
    // Phones pull what moved, and a newer edit on a phone still wins.
    const old = new Date(past).getTime();
    expect([several, one, twice, alone].map((x) => workouts.get(x.w)!.syncedAt.getTime() > old)).toEqual([true, true, true, false]);
    expect([several, one, twice, alone].map((x) => sets.get(x.s)!.syncedAt.getTime() > old)).toEqual([true, false, true, false]);
    expect([...workouts.values()].every((x) => x.updatedAt.getTime() === old)).toBe(true);
  }, 30_000);

  it("leaves the database with exactly the columns in schema.ts", async () => {
    const pg = new PGlite();
    await migrate(drizzle(pg, { schema }), { migrationsFolder: MIGRATIONS_FOLDER });
    const { rows } = await pg.query<{ c: string }>(`SELECT table_name || '.' || column_name AS c FROM information_schema.columns WHERE table_schema = 'public'`);
    const expected = Object.values(schema)
      .filter((t) => is(t, PgTable))
      .map((t) => getTableConfig(t))
      .flatMap((t) => t.columns.map((c) => `${t.name}.${c.name}`));
    expect(rows.map((r) => r.c).sort()).toEqual(expected.sort());
  }, 30_000);
});
