import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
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
});
