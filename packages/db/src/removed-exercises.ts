// Library exercises taken out in issue #210, by slug, with the one that stays in their place.
// free-exercise-db still has them, so `toLibraryRows()` leaves them out of a fresh database too. Existing
// databases: a data migration moves what users have on them and soft-deletes the rows.

/** Removed slug → the exercise that covers it. */
export const REPLACED_EXERCISES: Readonly<Record<string, string>> = {
  // The same exercise under two names
  "Cable_Rope_Overhead_Triceps_Extension": "Triceps_Overhead_Extension_with_Rope",
  "Rope_Crunch": "Cable_Crunch",
  "Push-Ups_With_Feet_Elevated": "Decline_Push-Up",
  "Incline_Push-Up_Medium": "Incline_Push-Up",
  "Incline_Dumbbell_Bench_With_Palms_Facing_In": "Hammer_Grip_Incline_DB_Bench_Press",
  "Neck_Press": "Barbell_Guillotine_Bench_Press",
  "Flat_Bench_Leg_Pull-In": "Leg_Pull-In",
  "Seated_Flat_Bench_Leg_Pull-In": "Seated_Leg_Tucks",
  "Seated_Dumbbell_Press": "Dumbbell_Shoulder_Press",
  "Seated_Barbell_Military_Press": "Barbell_Shoulder_Press",
  "Bent_Over_One-Arm_Long_Bar_Row": "One-Arm_Long_Bar_Row",
  "Inverted_Row_with_Straps": "Suspended_Row",
  "Parallel_Bar_Dip": "Dips_-_Triceps_Version",
  "High_Cable_Curls": "Overhead_Cable_Curl",
  "Standing_One-Arm_Dumbbell_Triceps_Extension": "Dumbbell_One-Arm_Triceps_Extension",
  "Lying_Triceps_Press": "EZ-Bar_Skullcrusher",
  "Dumbbell_Lying_Rear_Lateral_Raise": "Lying_Rear_Delt_Raise",
  "Jogging_Treadmill": "Running_Treadmill",
  "Step_Mill": "Stairmaster",
  // Covered by Start workout → Activity
  "Swimming_Freestyle": "Swimming_Pool",
  "Swimming_Backstroke": "Swimming_Pool",
  "Swimming_Breaststroke": "Swimming_Pool",
  "Swimming_Butterfly": "Swimming_Pool",
  "Kickboard_Swimming": "Swimming_Pool",
};

export const isRemoved = (slug: string) => slug in REPLACED_EXERCISES;
