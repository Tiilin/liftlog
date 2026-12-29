// Library exercises shown under the "Functional" chip (issue #202), and the ones free-exercise-db lacks.
// The list holds the common form of each move, not every variant, so the chip stays short.
// The exercises keep their own category, so statistics don't change.
// Names, muscle mapping and instructions of the added exercises are our own.

/** Exercises already in the library, by slug. */
export const CROSSFIT_SLUGS: ReadonlySet<string> = new Set([
  // Barbell
  "Barbell_Deadlift", "Sumo_Deadlift", "Barbell_Squat", "Front_Barbell_Squat", "Overhead_Squat", "Barbell_Walking_Lunge",
  "Standing_Military_Press", "Push_Press", "Power_Jerk", "Split_Jerk", "Clean", "Power_Clean", "Hang_Clean", "Clean_and_Jerk",
  "Snatch", "Power_Snatch", "Hang_Snatch",
  // Dumbbells, kettlebells and medicine ball
  "Dumbbell_Clean", "Dumbbell_Step_Ups", "Alternating_Renegade_Row", "Goblet_Squat", "Kettlebell_Thruster", "Kettlebell_Sumo_High_Pull",
  "One-Arm_Kettlebell_Swings", "One-Arm_Kettlebell_Snatch", "One-Arm_Kettlebell_Clean_and_Jerk",
  "Kettlebell_Turkish_Get-Up_Lunge_style", "Kettlebell_Turkish_Get-Up_Squat_style", "Overhead_Slam",
  // Bodyweight
  "Pullups", "Muscle_Up", "Kipping_Muscle_Up", "Calisthenics_Bar_Muscle_Up", "Calisthenics_Toes_to_Bar", "Rope_Climb", "Ring_Dips",
  "Pushups", "Handstand_Push-Ups", "Calisthenics_Handstand_Hold_Wall", "Bodyweight_Squat", "Bodyweight_Walking_Lunge",
  "Calisthenics_Pistol_Squat", "Sit-Up", "Calisthenics_L_Sit", "Calisthenics_Hollow_Body_Hold", "Burpees", "Front_Box_Jump",
  // Cardio and carries
  "Rope_Jumping", "Rowing_Stationary", "Fan_Bike", "Running_Outdoor", "Farmers_Walk", "Sled_Push", "Tire_Flip", "Sandbag_Load",
]);

export interface CrossfitExercise {
  slug: string;
  name: string;
  category: "strength" | "olympic weightlifting" | "plyometrics" | "cardio";
  level: "beginner" | "intermediate" | "expert";
  force: "push" | "pull";
  equipment: "barbell" | "dumbbell" | "kettlebells" | "medicine ball" | "machine" | "body only" | "other";
  trackingType: "weight_reps" | "reps_only" | "distance_duration";
  /** Strength moves with your own body as the load are also under the Calisthenics chip. */
  calisthenics: boolean;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
}

export const CROSSFIT_EXERCISES: CrossfitExercise[] = [
  {
    slug: "Barbell_Thruster", name: "Barbell Thruster", category: "strength", level: "intermediate", force: "push",
    equipment: "barbell", trackingType: "weight_reps", calisthenics: false,
    primaryMuscles: ["quadriceps", "shoulders"], secondaryMuscles: ["abdominals", "glutes", "hamstrings", "triceps"],
    instructions: [
      "Hold the bar on the front of your shoulders with the elbows high.",
      "Squat down until your hips are below your knees, chest up.",
      "Stand up fast and use the speed to press the bar overhead in one movement.",
      "Lower the bar to your shoulders and go straight into the next squat.",
    ],
  },
  {
    slug: "Dumbbell_Thruster", name: "Dumbbell Thruster", category: "strength", level: "beginner", force: "push",
    equipment: "dumbbell", trackingType: "weight_reps", calisthenics: false,
    primaryMuscles: ["quadriceps", "shoulders"], secondaryMuscles: ["abdominals", "glutes", "hamstrings", "triceps"],
    instructions: [
      "Hold a dumbbell at each shoulder with the palms facing each other.",
      "Squat down until your hips are below your knees, chest up.",
      "Stand up fast and use the speed to press the dumbbells overhead.",
      "Lower them to your shoulders and go straight into the next squat.",
    ],
  },
  {
    slug: "Hang_Power_Clean", name: "Hang Power Clean", category: "olympic weightlifting", level: "intermediate", force: "pull",
    equipment: "barbell", trackingType: "weight_reps", calisthenics: false,
    primaryMuscles: ["hamstrings"], secondaryMuscles: ["calves", "forearms", "glutes", "lower back", "quadriceps", "shoulders", "traps"],
    instructions: [
      "Stand tall with the bar at your thighs and your hands just outside your legs.",
      "Push your hips back and let the bar slide down to just above the knees, back flat.",
      "Extend the hips and knees fast, shrug and pull yourself under the bar.",
      "Catch it on your shoulders with the elbows high and the knees slightly bent, then stand up.",
    ],
  },
  {
    slug: "Dumbbell_Snatch", name: "Dumbbell Snatch", category: "strength", level: "intermediate", force: "pull",
    equipment: "dumbbell", trackingType: "weight_reps", calisthenics: false,
    primaryMuscles: ["hamstrings", "shoulders"], secondaryMuscles: ["glutes", "lower back", "quadriceps", "traps", "triceps"],
    instructions: [
      "Stand over a dumbbell with your feet hip-width apart and grip it with one hand, back flat.",
      "Stand up fast and pull the dumbbell up close to your body.",
      "Turn the wrist over and punch up, so that you catch it overhead with a straight arm.",
      "Lower it under control and switch hands.",
    ],
  },
  {
    slug: "Two-Arm_Kettlebell_Swings", name: "Two-Arm Kettlebell Swings", category: "strength", level: "beginner", force: "pull",
    equipment: "kettlebells", trackingType: "weight_reps", calisthenics: false,
    primaryMuscles: ["hamstrings", "glutes"], secondaryMuscles: ["abdominals", "forearms", "lower back", "shoulders"],
    instructions: [
      "Stand with your feet a little wider than your hips and hold the kettlebell with both hands.",
      "Push your hips back and swing the kettlebell between your legs, back flat.",
      "Drive the hips forward and let the kettlebell float up to eye level, or overhead for the American swing.",
      "Let it fall back between your legs and go straight into the next swing.",
    ],
  },
  {
    slug: "Wall_Ball", name: "Wall Ball", category: "strength", level: "beginner", force: "push",
    equipment: "medicine ball", trackingType: "weight_reps", calisthenics: false,
    primaryMuscles: ["quadriceps", "shoulders"], secondaryMuscles: ["abdominals", "glutes", "hamstrings", "triceps"],
    instructions: [
      "Stand an arm's length from a wall with a medicine ball in front of your chest.",
      "Squat down until your hips are below your knees, chest up.",
      "Stand up fast and throw the ball at a target about 3 m up.",
      "Catch the ball in front of your face and go straight into the next squat.",
    ],
  },
  {
    slug: "Kipping_Pull-Up", name: "Kipping Pull-Up", category: "strength", level: "intermediate", force: "pull",
    equipment: "body only", trackingType: "reps_only", calisthenics: true,
    primaryMuscles: ["lats"], secondaryMuscles: ["abdominals", "biceps", "forearms", "middle back", "shoulders"],
    instructions: [
      "Hang from a bar with your hands just outside your shoulders. Be able to do a few strict pull-ups first.",
      "Swing from the shoulders: chest forward with the legs behind you, then hollow with the legs in front.",
      "From the hollow position, drive the hips up and pull until your chin is over the bar.",
      "Push away from the bar and swing straight into the next one.",
    ],
  },
  {
    slug: "Chest-to-Bar_Pull-Up", name: "Chest-to-Bar Pull-Up", category: "strength", level: "expert", force: "pull",
    equipment: "body only", trackingType: "reps_only", calisthenics: true,
    primaryMuscles: ["lats"], secondaryMuscles: ["biceps", "forearms", "middle back", "shoulders"],
    instructions: [
      "Hang from a bar with your hands just outside your shoulders.",
      "Pull your elbows down and back until your chest touches the bar, below the collarbones.",
      "Lower to straight arms.",
    ],
  },
  {
    slug: "Wall_Walk", name: "Wall Walk", category: "strength", level: "intermediate", force: "push",
    equipment: "body only", trackingType: "reps_only", calisthenics: true,
    primaryMuscles: ["shoulders"], secondaryMuscles: ["abdominals", "chest", "triceps"],
    instructions: [
      "Lie face down with your feet against a wall and your hands beside your chest.",
      "Push up and walk your feet up the wall while your hands walk towards it.",
      "Stop when your chest is close to the wall, body straight and tight.",
      "Walk back down under control until your chest is on the floor.",
    ],
  },
  {
    slug: "Box_Jump_Over", name: "Box Jump Over", category: "plyometrics", level: "intermediate", force: "push",
    equipment: "other", trackingType: "reps_only", calisthenics: false,
    primaryMuscles: ["quadriceps"], secondaryMuscles: ["calves", "glutes", "hamstrings"],
    instructions: [
      "Stand facing a sturdy box, about a foot's length away.",
      "Swing your arms and jump up, landing softly with both feet on the box.",
      "Step or jump down on the other side.",
      "Turn around and jump back over for the next rep.",
    ],
  },
  {
    slug: "Double-Unders", name: "Double-Unders", category: "cardio", level: "intermediate", force: "push",
    equipment: "other", trackingType: "reps_only", calisthenics: false,
    primaryMuscles: ["calves"], secondaryMuscles: ["forearms", "quadriceps", "shoulders"],
    instructions: [
      "Hold the rope with your hands by your hips and your elbows close to your body.",
      "Find a rhythm with a few ordinary jumps.",
      "Jump a little higher with a straight body and flick the wrists, so that the rope passes twice under your feet.",
      "Land softly on the balls of your feet and jump again.",
    ],
  },
  {
    slug: "SkiErg", name: "SkiErg", category: "cardio", level: "beginner", force: "pull",
    equipment: "machine", trackingType: "distance_duration", calisthenics: false,
    primaryMuscles: ["lats"], secondaryMuscles: ["abdominals", "hamstrings", "shoulders", "triceps"],
    instructions: [
      "Stand facing the machine with your feet hip-width apart and hold the handles just above your head.",
      "Pull down by bending at the hips and pressing the handles past your thighs.",
      "Let your body do the work, not only the arms.",
      "Stand up tall again as the handles go back up.",
    ],
  },
];
