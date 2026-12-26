import type { Exercise } from "./exercise";

// Outdoor activities behind Start workout → Activity (issue #164): run, walk and mountain bike.
// Here and not in packages/db because the app carries them too: they can be started before the
// library has been fetched (issue #166). free-exercise-db has since added the first two under the
// same ids; ours win when seeding, so every database ends up with the same rows. Instructions are
// our own. Changing a row needs a data migration, like any library row.

const common = {
  primaryMuscles: ["quadriceps"],
  category: "cardio",
  level: "beginner",
  force: "push",
  mechanic: "compound",
  imagePaths: [],
  trackingType: "distance_duration",
  pregnancyFriendly: false,
  calisthenics: false,
  isCustom: false,
  ownerId: null,
} satisfies Partial<Exercise>;

/** `id` is `uuidV5(slug)`, as for the rest of the library (`packages/db/src/uuid.ts`). */
export const ACTIVITY_EXERCISES: readonly Omit<Exercise, "updatedAt" | "deletedAt">[] = [
  {
    ...common,
    id: "0c1001a4-5f02-5a69-a4a3-8e044f41669e",
    slug: "Running_Outdoor",
    name: "Running, Outdoor",
    equipment: "body only",
    secondaryMuscles: ["calves", "glutes", "hamstrings"],
    instructions: [
      "Start at a pace where you can still talk.",
      "Run tall with relaxed shoulders and land with your foot under your hips.",
      "Take short, quick steps instead of reaching forward.",
      "Slow down for the last few minutes.",
    ],
  },
  {
    ...common,
    id: "bd05efcb-3ff8-5bf9-922e-0bd75dbea9bf",
    slug: "Walking_Outdoor",
    name: "Walking, Outdoor",
    equipment: "body only",
    secondaryMuscles: ["calves", "glutes", "hamstrings"],
    instructions: [
      "Walk tall and let your arms swing.",
      "Keep a pace that makes you breathe a little faster.",
      "Add hills to make it harder.",
    ],
  },
  {
    ...common,
    id: "0cc3c298-b884-59dd-8f05-c05324c8a279",
    slug: "Mountain_Biking",
    name: "Mountain Biking",
    equipment: "other",
    secondaryMuscles: ["calves", "forearms", "glutes", "hamstrings"],
    instructions: [
      "Set the saddle so your knee is slightly bent at the bottom of the stroke.",
      "Stay seated on climbs and pick an easy gear before the hill starts.",
      "On descents, stand on level pedals with bent arms and knees and look ahead.",
      "Brake before the turn rather than in it.",
    ],
  },
];
