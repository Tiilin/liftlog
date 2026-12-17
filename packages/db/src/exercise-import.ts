import { freeExerciseDbRecordSchema, inferTrackingType } from "@liftlog/shared";
import { z } from "zod";
import type { exercises } from "./schema";
import { uuidV5 } from "./uuid";

export const FREE_EXERCISE_DB_URL =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json";

type ExerciseInsert = typeof exercises.$inferInsert;

/** Map raw free-exercise-db JSON to rows for the exercises table. */
export function toExerciseRows(raw: unknown): ExerciseInsert[] {
  const records = z.array(freeExerciseDbRecordSchema).parse(raw);
  return records.map((r) => ({
    id: uuidV5(r.id),
    slug: r.id,
    name: r.name,
    primaryMuscles: r.primaryMuscles,
    secondaryMuscles: r.secondaryMuscles,
    equipment: r.equipment ?? null,
    category: r.category,
    level: r.level ?? null,
    force: r.force ?? null,
    mechanic: r.mechanic ?? null,
    instructions: r.instructions,
    imagePaths: r.images,
    trackingType: inferTrackingType({ name: r.name, category: r.category, equipment: r.equipment ?? null }),
    isCustom: false,
    ownerId: null,
  }));
}
