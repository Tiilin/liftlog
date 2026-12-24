// Library exercises shown under the "Calisthenics" chip (issue #147), and the ones free-exercise-db lacks.
// Calisthenics here = strength moves with your own body as the load: bars, rings, parallel bars,
// straps or the floor. The exercises keep their own category, so statistics don't change.
// Left out: sit-up and crunch variants, machine and dumbbell versions, jumps and stretches.
// Names, muscle mapping and instructions of the added exercises are our own.

/** Existing library exercises and yoga poses, by slug. */
export const CALISTHENICS_SLUGS: ReadonlySet<string> = new Set([
  // Pull
  "Pullups", "Chin-Up", "V-Bar_Pullup", "Wide-Grip_Rear_Pull-Up", "Scapular_Pull-Up", "Band_Assisted_Pull-Up",
  "Gironda_Sternum_Chins", "Mixed_Grip_Chin", "One_Arm_Chin-Up", "Side_To_Side_Chins", "Weighted_Pull_Ups",
  "Muscle_Up", "Kipping_Muscle_Up", "Rope_Climb", "Bodyweight_Mid_Row", "Inverted_Row", "Inverted_Row_with_Straps", "Suspended_Row",
  // Push
  "Pushups", "Push-Up_Wide", "Push-Ups_-_Close_Triceps_Position", "Push-Ups_With_Feet_Elevated", "Decline_Push-Up",
  "Incline_Push-Up", "Incline_Push-Up_Close-Grip", "Incline_Push-Up_Medium", "Incline_Push-Up_Reverse_Grip", "Incline_Push-Up_Wide",
  "Clock_Push-Up", "Pushups_Close_and_Wide_Hand_Positions", "Single-Arm_Push-Up", "Suspended_Push-Up", "Push_Up_to_Side_Plank",
  "Plyo_Push-up", "Handstand_Push-Ups", "Bench_Dips", "Dips_-_Chest_Version", "Dips_-_Triceps_Version", "Parallel_Bar_Dip",
  "Ring_Dips", "Body-Up", "Body_Tricep_Press",
  // Legs
  "Bodyweight_Squat", "Bodyweight_Walking_Lunge", "Freehand_Jump_Squat", "Single-Leg_High_Box_Squat", "Suspended_Split_Squat",
  "Step-up_with_Knee_Raise", "Butt_Lift_Bridge", "Single_Leg_Glute_Bridge", "Floor_Glute-Ham_Raise",
  // Core
  "Hanging_Leg_Raise", "Hanging_Pike", "Wind_Sprints", "Gorilla_Chin_Crunch", "Knee_Hip_Raise_On_Parallel_Bars",
  "Plank", "Side_Bridge", "Suspended_Fallout", "Spider_Crawl",
  // Balance
  "Yoga_Handstand", "Yoga_Forearm_Stand", "Yoga_Crow_Pose",
]);

export interface CalisthenicsExercise {
  slug: string;
  name: string;
  level: "beginner" | "intermediate" | "expert";
  force: "push" | "pull" | "static";
  mechanic: "compound" | "isolation";
  equipment: "body only" | "other";
  trackingType: "reps_only" | "duration";
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
}

type Extra = Partial<Pick<CalisthenicsExercise, "equipment" | "mechanic">>;
const entry =
  (force: CalisthenicsExercise["force"], trackingType: CalisthenicsExercise["trackingType"]) =>
  (name: string, level: CalisthenicsExercise["level"], primary: string[], secondary: string[], instructions: string[], extra: Extra = {}): CalisthenicsExercise => ({
    slug: `Calisthenics_${name.replace(/[^A-Za-z0-9]+/g, "_").replace(/_$/, "")}`,
    name, level, force, trackingType, mechanic: "compound", equipment: "body only", primaryMuscles: primary, secondaryMuscles: secondary, instructions, ...extra,
  });
const hold = entry("static", "duration");
const pull = entry("pull", "reps_only");
const push = entry("push", "reps_only");

/** Easier versions carry the full move's name first, so a progression stays together in the list. */
export const CALISTHENICS_EXERCISES: CalisthenicsExercise[] = [
  // Levers, planche and other holds
  hold("Front Lever", "expert", ["lats"], ["abdominals", "middle back", "shoulders"], [
    "Hang from a bar with an overhand grip and straight arms.",
    "Pull the shoulder blades down and lift your body until it is horizontal, face up.",
    "Hold with straight arms, hips level with the shoulders and legs together.",
    "Lower slowly back to the hang.",
  ]),
  hold("Front Lever (Tuck)", "intermediate", ["lats"], ["abdominals", "middle back", "shoulders"], [
    "Hang from a bar with an overhand grip and straight arms.",
    "Tuck your knees to your chest and lean back until your back is horizontal.",
    "Hold with straight arms and the shoulder blades pulled down.",
    "To make it harder, move the knees away from the chest while the back stays flat.",
  ]),
  pull("Front Lever Raise", "expert", ["lats"], ["abdominals", "middle back", "shoulders"], [
    "Hang from a bar with straight arms and a tight body.",
    "Keep the arms straight and raise your body in one line until it is horizontal.",
    "Pause, then lower under control to the hang.",
  ]),
  hold("Back Lever", "expert", ["shoulders"], ["abdominals", "biceps", "chest", "lats", "lower back"], [
    "Hang from a bar or rings and bring your legs up and through your arms until you are upside down.",
    "Lower your body behind you until it is horizontal, face down.",
    "Hold with straight arms and a straight body.",
    "Tuck and return the same way. Build up slowly, because the hold loads the elbows and shoulders.",
  ]),
  hold("Back Lever (Tuck)", "intermediate", ["shoulders"], ["abdominals", "biceps", "chest", "lats"], [
    "Hang from a bar or rings, tuck your knees and pass your legs through your arms.",
    "Lower your hips behind you until your back is horizontal, with the knees still tucked.",
    "Hold with straight arms, then return the same way.",
  ]),
  hold("Planche", "expert", ["shoulders"], ["abdominals", "chest", "triceps"], [
    "Place your hands on the floor or parallettes, arms straight.",
    "Push the floor away, round the upper back and lean the shoulders well in front of the hands.",
    "Lift the feet and hold the whole body horizontal, legs straight and together.",
  ]),
  hold("Planche (Straddle)", "expert", ["shoulders"], ["abdominals", "chest", "triceps"], [
    "Start as for the full planche, with straight arms and the shoulders in front of the hands.",
    "Lift the feet and hold the body horizontal with the legs straight and wide apart.",
    "The wider the legs, the easier the hold.",
  ]),
  hold("Planche (Tuck)", "intermediate", ["shoulders"], ["abdominals", "chest", "triceps"], [
    "Squat down and place your hands on the floor or parallettes, arms straight.",
    "Lean the shoulders forward, round the upper back and lift the feet with the knees tucked to the chest.",
    "Hold with the hips at shoulder height.",
  ]),
  hold("Planche Lean", "beginner", ["shoulders"], ["abdominals", "chest", "triceps"], [
    "Start at the top of a push-up with straight arms.",
    "Lean forward until the shoulders are in front of the hands.",
    "Hold with a rounded upper back and a straight body. Lean further to make it harder.",
  ]),
  hold("L-Sit", "intermediate", ["abdominals"], ["quadriceps", "shoulders", "triceps"], [
    "Support yourself on parallel bars, parallettes or the floor with straight arms.",
    "Push the shoulders down and lift straight legs until they are horizontal.",
    "Hold without letting the shoulders rise.",
  ]),
  hold("L-Sit (Tuck)", "beginner", ["abdominals"], ["shoulders", "triceps"], [
    "Support yourself on parallel bars, parallettes or the floor with straight arms.",
    "Push the shoulders down and lift your knees until the thighs are horizontal.",
    "Hold, and straighten one leg at a time when it gets easy.",
  ]),
  hold("Human Flag", "expert", ["abdominals"], ["lats", "shoulders", "triceps"], [
    "Grip a vertical pole with one hand high and one hand low, both arms straight.",
    "Push with the lower arm and pull with the upper one.",
    "Lift your body sideways until it is horizontal and hold. Train both sides.",
  ]),
  hold("Hollow Body Hold", "beginner", ["abdominals"], ["quadriceps"], [
    "Lie on your back and press the lower back into the floor.",
    "Lift your shoulders and straight legs a little off the floor, arms by your ears.",
    "Hold without letting the lower back come up. Bend the knees to make it easier.",
  ]),
  hold("Dead Hang", "beginner", ["forearms"], ["lats", "shoulders"], [
    "Grip a bar at shoulder width with straight arms.",
    "Lift your feet and hang still while you breathe.",
    "Step down before your grip gives way.",
  ]),
  hold("Handstand Hold (Wall)", "intermediate", ["shoulders"], ["abdominals", "traps", "triceps"], [
    "Place your hands on the floor close to a wall and walk or kick up until your feet rest on it.",
    "Push the floor away, with straight arms and the ribs pulled in.",
    "Hold, then come down one foot at a time.",
  ]),
  hold("Support Hold", "beginner", ["triceps"], ["chest", "shoulders"], [
    "Get to the top of a dip on parallel bars or rings.",
    "Hold with straight arms, shoulders pushed down and a still body.",
    "On rings, turn the palms slightly forward.",
  ], { equipment: "other" }),
  hold("Wall Sit", "beginner", ["quadriceps"], ["calves", "glutes"], [
    "Lean your back against a wall and slide down until your knees are at 90 degrees.",
    "Hold with your weight on the heels and your hands off your legs.",
  ]),
  // Pull
  pull("Archer Pull-Up", "expert", ["lats"], ["biceps", "forearms", "middle back"], [
    "Hang from a bar with a wide overhand grip.",
    "Pull towards one hand while the other arm straightens along the bar.",
    "Lower under control and switch sides.",
  ]),
  pull("L-Sit Pull-Up", "intermediate", ["lats"], ["abdominals", "biceps", "middle back"], [
    "Hang from a bar and lift straight legs until they are horizontal.",
    "Pull up until your chin is over the bar without dropping the legs.",
    "Lower to straight arms.",
  ]),
  pull("Negative Pull-Up", "beginner", ["lats"], ["biceps", "forearms", "middle back"], [
    "Step or jump up so that your chin is over the bar.",
    "Lower yourself as slowly as you can, for three to five seconds, to straight arms.",
    "Step back up and repeat.",
  ]),
  pull("Bar Muscle-Up", "expert", ["lats"], ["abdominals", "chest", "shoulders", "triceps"], [
    "Hang from a bar with an overhand grip and swing slightly forward.",
    "Pull hard and high, bringing the bar towards your lower chest.",
    "Lean over the bar, turn the wrists and press to straight arms.",
    "Lower under control.",
  ]),
  pull("Skin the Cat", "intermediate", ["lats"], ["abdominals", "shoulders"], [
    "Hang from a bar or rings with straight arms.",
    "Tuck your knees, bring them up and through your arms and lower behind you as far as is comfortable.",
    "Return the same way with straight arms.",
  ]),
  // Push
  push("Pike Push-Up", "beginner", ["shoulders"], ["chest", "triceps"], [
    "Start in a push-up and walk your feet in until your hips are high.",
    "Bend the elbows and lower the top of your head towards the floor in front of your hands.",
    "Press back up. Put your feet on a box to make it harder.",
  ]),
  push("Archer Push-Up", "intermediate", ["chest"], ["shoulders", "triceps"], [
    "Start in a push-up with your hands wide apart.",
    "Lower towards one hand while the other arm straightens out to the side.",
    "Press back up and switch sides.",
  ]),
  push("Pseudo Planche Push-Up", "intermediate", ["chest"], ["abdominals", "shoulders", "triceps"], [
    "Start in a push-up with your hands beside your waist and your fingers turned out.",
    "Lean forward so the shoulders stay in front of the hands.",
    "Lower and press up without losing the lean.",
  ]),
  push("Knee Push-Up", "beginner", ["chest"], ["shoulders", "triceps"], [
    "Start in a push-up with your knees on the floor and a straight line from knees to head.",
    "Lower your chest to the floor with the elbows at about 45 degrees.",
    "Press back up without bending at the hips.",
  ]),
  push("Ring Push-Up", "intermediate", ["chest"], ["abdominals", "shoulders", "triceps"], [
    "Hang the rings just above the floor and start at the top of a push-up on them.",
    "Lower with the rings close to your body.",
    "Press up and turn the palms slightly forward at the top.",
  ], { equipment: "other" }),
  push("Straight Bar Dip", "intermediate", ["chest"], ["shoulders", "triceps"], [
    "Support yourself on top of a single bar with straight arms and the bar against your hips.",
    "Lean forward and lower until your chest is close to the bar.",
    "Press back up to straight arms.",
  ]),
  // Legs
  push("Pistol Squat", "expert", ["quadriceps"], ["calves", "glutes", "hamstrings"], [
    "Stand on one leg with the other leg straight in front of you.",
    "Sit down as low as you can with the heel on the floor.",
    "Stand up without putting the other foot down. Hold on to something to make it easier.",
  ]),
  push("Shrimp Squat", "expert", ["quadriceps"], ["calves", "glutes", "hamstrings"], [
    "Stand on one leg and hold the other foot behind you.",
    "Lower until the back knee touches the floor.",
    "Stand up again without pushing off with the back leg.",
  ]),
  push("Cossack Squat", "beginner", ["quadriceps"], ["adductors", "glutes", "hamstrings"], [
    "Stand with your feet wide apart.",
    "Shift to one side and squat down on that leg while the other stays straight.",
    "Push back to the middle and switch sides.",
  ]),
  push("Bulgarian Split Squat (Bodyweight)", "beginner", ["quadriceps"], ["glutes", "hamstrings"], [
    "Stand a long step in front of a bench with the back foot on it.",
    "Lower until the front thigh is about horizontal.",
    "Push through the front foot to stand up. Do all reps, then switch legs.",
  ]),
  push("Single-Leg Calf Raise (Bodyweight)", "beginner", ["calves"], [], [
    "Stand on the edge of a step on one foot, heel hanging free.",
    "Lower the heel, then rise as high as you can.",
    "Pause at the top. Do all reps, then switch legs.",
  ], { mechanic: "isolation" }),
  // Core
  pull("Toes to Bar", "intermediate", ["abdominals"], ["forearms", "lats"], [
    "Hang from a bar with straight arms.",
    "Lift your legs, as straight as you can, until your toes touch the bar.",
    "Lower slowly without swinging.",
  ]),
  pull("Hanging Windshield Wipers", "expert", ["abdominals"], ["forearms", "lats"], [
    "Hang from a bar and lift your legs until they point up.",
    "Rotate the legs to one side with the shoulders still.",
    "Bring them back over the middle to the other side.",
  ]),
  pull("Dragon Flag", "expert", ["abdominals"], ["glutes", "lats", "lower back"], [
    "Lie on a bench and hold on to it behind your head.",
    "Lift your body in one straight line, resting on the upper back only.",
    "Lower slowly without bending the hips and stop just above the bench.",
  ]),
];
