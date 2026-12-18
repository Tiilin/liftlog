import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER } from "../src/migrate";
import * as schema from "../src/schema";
import { libraryExerciseCount, upsertLibraryExercises } from "../src/seed-exercises";
import { toExerciseRows } from "../src/exercise-import";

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
});
