import { z } from "zod";
import { TRACKING_TYPES } from "./enums";

export const EXERCISE_IMAGE_BASE =
  "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/";

export const exerciseSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  primaryMuscles: z.array(z.string()),
  secondaryMuscles: z.array(z.string()),
  equipment: z.string().nullable(),
  category: z.string(),
  level: z.string().nullable(),
  force: z.string().nullable(),
  mechanic: z.string().nullable(),
  instructions: z.array(z.string()),
  imagePaths: z.array(z.string()),
  trackingType: z.enum(TRACKING_TYPES),
  isCustom: z.boolean(),
  ownerId: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** Set when a custom exercise was deleted; only returned on incremental pulls. */
  deletedAt: z.iso.datetime().nullable(),
});
export type Exercise = z.infer<typeof exerciseSchema>;

export const exerciseListResponseSchema = z.object({
  exercises: z.array(exerciseSchema),
  version: z.string(),
});
export type ExerciseListResponse = z.infer<typeof exerciseListResponseSchema>;

export function exerciseImageUrl(path: string): string {
  return EXERCISE_IMAGE_BASE + path.split("/").map(encodeURIComponent).join("/");
}

/** Raw record shape in free-exercise-db's dist/exercises.json */
export const freeExerciseDbRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  force: z.string().nullable().optional(),
  level: z.string().nullable().optional(),
  mechanic: z.string().nullable().optional(),
  equipment: z.string().nullable().optional(),
  primaryMuscles: z.array(z.string()),
  secondaryMuscles: z.array(z.string()),
  instructions: z.array(z.string()),
  category: z.string(),
  images: z.array(z.string()),
});
export type FreeExerciseDbRecord = z.infer<typeof freeExerciseDbRecordSchema>;

/** Infer how sets are tracked for a library exercise. */
export function inferTrackingType(r: Pick<FreeExerciseDbRecord, "category" | "equipment" | "name">): (typeof TRACKING_TYPES)[number] {
  const name = r.name.toLowerCase();
  if (r.category === "cardio") return "distance_duration";
  if (r.category === "stretching" || /\b(plank|hold|wall sit|hang)\b/.test(name)) return "duration";
  if (r.equipment === "body only" && r.category !== "plyometrics") return "reps_only";
  return "weight_reps";
}

/** The user's own way of logging an exercise (overrides its trackingType). */
export const exercisePrefSchema = z.object({
  id: z.uuid(),
  exerciseId: z.uuid(),
  trackingType: z.enum(TRACKING_TYPES).nullable(),
  userId: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});
export type ExercisePref = z.infer<typeof exercisePrefSchema>;
