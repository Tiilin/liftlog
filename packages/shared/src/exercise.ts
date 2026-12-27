import { z } from "zod";
import { TRACKING_TYPES, type TrackingType } from "./enums";
import { MUSCLE_GROUPS } from "./muscles";

export const EXERCISE_IMAGE_BASE =
  "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/";
/** Our own illustrations (yoga poses, issue #54), committed under assets/exercises/ and served by jsDelivr, never Render. */
export const OWN_IMAGE_BASE = "https://cdn.jsdelivr.net/gh/Tiilin/liftlog@main/assets/exercises/";
const OWN_IMAGE_PREFIX = "yoga/";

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
  /** Curated as commonly suitable during pregnancy. Missing on rows cached before the field existed. */
  pregnancyFriendly: z.boolean().optional(),
  /** Shown under the Calisthenics chip, whatever the category. Missing on rows cached before the field existed. */
  calisthenics: z.boolean().optional(),
  /** Shown under the CrossFit chip, whatever the category. Missing on rows cached before the field existed. */
  crossfit: z.boolean().optional(),
  isCustom: z.boolean(),
  ownerId: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** Set when a custom exercise was deleted; only returned on incremental pulls. */
  deletedAt: z.iso.datetime().nullable(),
});
export type Exercise = z.infer<typeof exerciseSchema>;

/**
 * An exercise the user created, as the app pushes it (issue #161). The server decides the rest:
 * the owner, the slug, no images and no library flags.
 */
export const ownExerciseSchema = exerciseSchema
  .pick({ id: true, equipment: true, category: true, trackingType: true, updatedAt: true, deletedAt: true })
  .extend({
    name: z.string().trim().min(1).max(200),
    primaryMuscles: z.array(z.enum(MUSCLE_GROUPS)),
    secondaryMuscles: z.array(z.enum(MUSCLE_GROUPS)),
    instructions: z.array(z.string().max(5000)).max(500),
  });
export type OwnExercise = z.infer<typeof ownExerciseSchema>;

/** The whole exercise row from what its owner filled in. */
export const ownExerciseRow = (e: OwnExercise, ownerId: string): Exercise => ({
  ...e, slug: `own-${e.id}`, level: null, force: null, mechanic: null, imagePaths: [], pregnancyFriendly: false, calisthenics: false, crossfit: false, isCustom: true, ownerId,
});

export const exerciseListResponseSchema = z.object({
  exercises: z.array(exerciseSchema),
  version: z.string(),
});
export type ExerciseListResponse = z.infer<typeof exerciseListResponseSchema>;

export function exerciseImageUrl(path: string): string {
  // Licensed illustrations that may not be public are synced inline (see SPEC: private images).
  if (path.startsWith("data:")) return path;
  const base = path.startsWith(OWN_IMAGE_PREFIX) ? OWN_IMAGE_BASE : EXERCISE_IMAGE_BASE;
  return base + path.split("/").map(encodeURIComponent).join("/");
}

/** True for vector illustrations (yoga poses), which are shown whole rather than cropped. */
export const isIllustration = (path: string) => path.startsWith("data:image/") || path.endsWith(".svg");

/**
 * Yoga poses whose illustration is a Flaticon icon (free licence, attribution required, no
 * redistribution). The files come from a private repo at release time (issue #60).
 */
export const FLATICON_CREDITS: Record<string, { author: string; url: string }> = {
  Yoga_Crow_Pose: { author: "monkik", url: "https://www.flaticon.com/free-icons/easy" },
  Yoga_Dolphin_Pose: { author: "monkik", url: "https://www.flaticon.com/free-icons/easy" },
  ...Object.fromEntries(
    [
      "Yoga_Boat_Pose", "Yoga_Half_Boat_Pose", "Yoga_Butterfly_Pose", "Yoga_Chair_Pose", "Yoga_Eagle_Pose",
      "Yoga_Extended_Hand_to_Toe_Pose", "Yoga_Extended_Side_Angle_Pose", "Yoga_Forearm_Stand", "Yoga_Garland_Pose",
      "Yoga_Half_Lord_of_the_Fishes_Pose", "Yoga_Lotus_Pose", "Yoga_Pigeon_Pose", "Yoga_Reverse_Warrior",
      "Yoga_Sphinx_Pose", "Yoga_Standing_Forward_Bend", "Yoga_Tree_Pose",
    ].map((slug) => [slug, { author: "dDara", url: "https://www.flaticon.com/free-icons/yoga" }]),
  ),
};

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

/**
 * Library exercises whose name, category and equipment point the wrong way (issue #46).
 * Keyed by free-exercise-db name.
 */
const TRACKING_OVERRIDES: Record<string, (typeof TRACKING_TYPES)[number]> = {
  "Push Up to Side Plank": "reps_only",
  "Side Bridge": "duration",
  "Isometric Neck Exercise - Front And Back": "duration",
  "Isometric Neck Exercise - Sides": "duration",
  "Isometric Chest Squeezes": "duration",
  "Balance Board": "duration",
  "Battling Ropes": "duration",
  "Downward Facing Balance": "reps_only",
  // Cardio with no meaningful distance
  Stairmaster: "duration",
  "Step Mill": "duration",
  "Rope Jumping": "duration",
  "Shadow Boxing": "duration",
  Burpees: "reps_only",
  "Jumping Jacks": "reps_only",
  // Carries and sled work: load moved over a distance (issue #47)
  "Farmer's Walk": "weight_distance",
  "Yoke Walk": "weight_distance",
  "Rickshaw Carry": "weight_distance",
  "Sled Push": "weight_distance",
  "Sled Drag - Harness": "weight_distance",
  "Backward Drag": "weight_distance",
  "Bear Crawl Sled Drags": "weight_distance",
  "Forward Drag with Press": "weight_distance",
  "Sled Overhead Backward Walk": "weight_distance",
  "Prowler Sprint": "weight_distance",
};

/** Bodyweight moves that free-exercise-db files under equipment "other" (bars, rings, straps). */
const BODYWEIGHT_OTHER =
  /pull-?ups?\b|\bchin|\bdips?\b|muscle up|inverted row|bodyweight|suspended|hyperextensions? \(|ab roller|parallel bars|rope climb|hamstring slides|high box squat|london bridges/;

/** Infer how sets are tracked for a library exercise. */
export function inferTrackingType(r: Pick<FreeExerciseDbRecord, "category" | "equipment" | "name">): (typeof TRACKING_TYPES)[number] {
  const override = TRACKING_OVERRIDES[r.name];
  if (override) return override;
  const name = r.name.toLowerCase();
  if (r.category === "cardio") return "distance_duration";
  // "hang" alone would also catch Hang Clean / Hang Snatch
  if (r.category === "stretching" || /\b(plank|hold|wall sit|dead hang)\b/.test(name)) return "duration";
  if (r.equipment === "body only") return "reps_only";
  if (r.category === "plyometrics" && r.equipment === "other") return "reps_only";
  if (!name.includes("weighted")) {
    if (r.equipment === "exercise ball") return "reps_only";
    if (r.equipment === "other" && BODYWEIGHT_OTHER.test(name)) return "reps_only";
  }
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

/** Per-user "Log as" choices: exercise id → tracking type (null = the exercise's own). */
export type TrackingOverrides = ReadonlyMap<string, TrackingType | null>;

/**
 * How the user logs an exercise: their own "Log as" choice, else the exercise's type.
 * Used by the app and the MCP tools so both read sets the same way.
 */
export function effectiveTracking(
  exercise: { id: string; trackingType: TrackingType } | undefined,
  overrides: TrackingOverrides | undefined,
): TrackingType {
  if (!exercise) return "weight_reps";
  return overrides?.get(exercise.id) ?? exercise.trackingType;
}
