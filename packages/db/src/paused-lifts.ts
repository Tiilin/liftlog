// The paused variations of the competition lifts (issue #263), which free-exercise-db lacks.
// Names, muscle mapping and instructions are our own. No pictures: the app draws them.

export interface PausedLift {
  slug: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
}

export const PAUSED_LIFTS: PausedLift[] = [
  {
    slug: "Paused_Squat", name: "Paused Squat",
    primaryMuscles: ["quadriceps"], secondaryMuscles: ["calves", "glutes", "hamstrings", "lower back"],
    instructions: [
      "Squat down as usual, with a weight lighter than your normal squat.",
      "Stop at the bottom for 2 seconds. Stay tight and keep your breath held.",
      "Stand up without bouncing.",
    ],
  },
  {
    slug: "Paused_Bench_Press", name: "Paused Bench Press",
    primaryMuscles: ["chest"], secondaryMuscles: ["shoulders", "triceps"],
    instructions: [
      "Lower the bar to your chest as usual, with a weight lighter than your normal bench press.",
      "Hold it still on your chest for 1 to 2 seconds without letting it sink in.",
      "Press it up.",
    ],
  },
];
