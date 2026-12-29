import type { Exercise } from "./exercise";

// Activities behind Start workout → Activity (issue #164): run, walk, mountain bike and swims.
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
  {
    ...common,
    id: "5db6b76c-8137-5632-b178-dcaba8248982",
    slug: "Swimming_Pool",
    name: "Swimming, Pool",
    equipment: "other",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["shoulders", "triceps", "calves"],
    force: "pull",
    instructions: [
      "Warm up with a few easy lengths.",
      "Keep your body long and flat near the surface.",
      "Breathe out under water, so you only breathe in when you turn your head.",
      "Rest at the wall when your technique slips.",
    ],
  },
  {
    ...common,
    id: "4a3dcd22-bb6e-5a0c-9e3d-288654464e57",
    slug: "Swimming_Open_Water",
    name: "Swimming, Open Water",
    equipment: "other",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["shoulders", "triceps", "calves"],
    force: "pull",
    instructions: [
      "Wear a bright cap, tow a float and never swim alone.",
      "Get used to the cold before you start swimming.",
      "Look up every few strokes to keep your direction.",
      "Follow the shore instead of heading straight out.",
    ],
  },
  {
    ...common,
    id: "41b620d4-a85f-5412-9011-eef91d5e68ef",
    slug: "Cross_Country_Skiing",
    name: "Cross-Country Skiing",
    equipment: "other",
    secondaryMuscles: ["calves", "glutes", "hamstrings", "lats", "shoulders", "triceps"],
    instructions: [
      "Start easy until you are warm.",
      "Keep your weight over one ski at a time and let it glide.",
      "Push the poles past your hips and swing the arms forward again relaxed.",
      "Shorten the steps uphill instead of pushing harder.",
    ],
  },
  {
    ...common,
    id: "2e5ddbfe-0ed5-5661-add1-cc64bf2e0358",
    slug: "Roller_Skiing",
    name: "Roller Skiing",
    equipment: "other",
    secondaryMuscles: ["calves", "glutes", "hamstrings", "lats", "shoulders", "triceps"],
    instructions: [
      "Wear a helmet and gloves, and pick a flat, quiet road with good asphalt.",
      "Learn to brake before you go anywhere with hills.",
      "Keep your weight over one ski at a time, as on snow.",
      "Push the poles past your hips and keep the tips sharp.",
    ],
  },
];
