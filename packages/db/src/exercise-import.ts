import { ACTIVITY_EXERCISES, freeExerciseDbRecordSchema, inferTrackingType } from "@liftlog/shared";
import { z } from "zod";
import type { exercises } from "./schema";
import { CALISTHENICS_EXERCISES, CALISTHENICS_SLUGS } from "./calisthenics";
import { CROSSFIT_EXERCISES, CROSSFIT_SLUGS } from "./crossfit";
import { PAUSED_LIFTS } from "./paused-lifts";
import { isPregnancyFriendly } from "./pregnancy";
import { isRemoved } from "./removed-exercises";
import { uuidV5, YOGA_NAMESPACE } from "./uuid";
import { YOGA_POSES } from "./yoga-poses";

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
    pregnancyFriendly: isPregnancyFriendly(r.id),
    calisthenics: CALISTHENICS_SLUGS.has(r.id),
    crossfit: CROSSFIT_SLUGS.has(r.id),
    isCustom: false,
    ownerId: null,
  }));
}

/** Yoga poses (issue #14): category "yoga", held for time, no equipment. No images: the app draws them. */
export function toYogaRows(): ExerciseInsert[] {
  return YOGA_POSES.map((p) => ({
    id: uuidV5(p.slug, YOGA_NAMESPACE),
    slug: p.slug,
    name: p.name,
    primaryMuscles: p.primaryMuscles,
    secondaryMuscles: p.secondaryMuscles,
    equipment: "body only",
    category: "yoga",
    level: p.level,
    force: "static",
    mechanic: null,
    instructions: p.instructions,
    imagePaths: [],
    trackingType: "duration",
    pregnancyFriendly: isPregnancyFriendly(p.slug),
    calisthenics: CALISTHENICS_SLUGS.has(p.slug),
    crossfit: CROSSFIT_SLUGS.has(p.slug),
    isCustom: false,
    ownerId: null,
  }));
}

/** Calisthenics exercises that free-exercise-db lacks (issue #147). They count as strength and have no images. */
export function toCalisthenicsRows(): ExerciseInsert[] {
  return CALISTHENICS_EXERCISES.map((e) => ({
    ...e,
    id: uuidV5(e.slug),
    category: "strength",
    imagePaths: [],
    pregnancyFriendly: false,
    calisthenics: true,
    crossfit: CROSSFIT_SLUGS.has(e.slug),
    isCustom: false,
    ownerId: null,
  }));
}

/** Thrusters, wall balls and other functional fitness exercises that free-exercise-db lacks (issue #202). No images. */
export function toCrossfitRows(): ExerciseInsert[] {
  return CROSSFIT_EXERCISES.map((e) => ({
    ...e,
    id: uuidV5(e.slug),
    mechanic: "compound",
    crossfit: true,
    imagePaths: [],
    pregnancyFriendly: false,
    isCustom: false,
    ownerId: null,
  }));
}

/** Paused squat and paused bench press (issue #263). No images. */
export function toPausedRows(): ExerciseInsert[] {
  return PAUSED_LIFTS.map((e) => ({
    ...e,
    id: uuidV5(e.slug),
    equipment: "barbell",
    category: "strength",
    level: "intermediate",
    force: "push",
    mechanic: "compound",
    imagePaths: [],
    trackingType: "weight_reps",
    pregnancyFriendly: false,
    calisthenics: false,
    crossfit: false,
    isCustom: false,
    ownerId: null,
  }));
}

/** Outdoor running, walking and mountain biking (issue #164). No images. */
export function toActivityRows(): ExerciseInsert[] {
  return ACTIVITY_EXERCISES.map((e) => ({ ...e, crossfit: CROSSFIT_SLUGS.has(e.slug) }));
}

/** The whole library from free-exercise-db's JSON and our own additions, which win where both have an exercise. */
export function toLibraryRows(raw: unknown): ExerciseInsert[] {
  const rows = [...toExerciseRows(raw), ...toYogaRows(), ...toCalisthenicsRows(), ...toCrossfitRows(), ...toPausedRows(), ...toActivityRows()];
  return [...new Map(rows.filter((r) => !isRemoved(r.slug)).map((r) => [r.id, r])).values()];
}
