// Outdoor activities behind Start workout → Activity (issue #164): run, walk and mountain bike.
// The app finds them by slug (`apps/web/src/data/activities.ts`), so the library must have them.
// free-exercise-db has since added the first two under the same ids; ours win when seeding, so an
// existing database and a fresh one end up with the same rows. Instructions are our own.

export interface ActivityExercise {
  slug: string;
  name: string;
  equipment: "body only" | "other";
  secondaryMuscles: string[];
  instructions: string[];
}

export const ACTIVITY_EXERCISES: ActivityExercise[] = [
  {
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
