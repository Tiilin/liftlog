// Library exercises flagged "Pregnancy-friendly" (issue #15).
// A conservative pick based on ACOG's guidance on exercise during pregnancy
// (https://www.acog.org/womens-health/faqs/exercise-during-pregnancy): moderate strength work on
// machines, cables, dumbbells and bands, low-impact cardio, standing or seated stretches, and gentle
// yoga. Left out: lying on the back or stomach, crunches and twists, jumping, heavy barbell and
// olympic lifts, balance poses with a fall risk, and inversions. It is a starting point for browsing,
// not medical advice; the app shows a note to talk to a midwife or doctor.
//
// Changing this list for existing databases needs a data migration that updates the rows by slug
// and bumps updated_at (see 0010_yoga_pregnancy), because the release step only seeds an empty library.

/** free-exercise-db ids */
export const PREGNANCY_FRIENDLY_LIBRARY = [
  // Low-impact cardio
  "Bicycling_Stationary",
  "Recumbent_Bike",
  "Elliptical_Trainer",
  "Walking_Treadmill",
  // Legs and hips
  "Bodyweight_Squat",
  "Goblet_Squat",
  "Dumbbell_Squat_To_A_Bench",
  "Plie_Dumbbell_Squat",
  "Leg_Press",
  "Leg_Extensions",
  "Seated_Leg_Curl",
  "Seated_Calf_Raise",
  "Standing_Dumbbell_Calf_Raise",
  "Thigh_Abductor",
  "Thigh_Adductor",
  "Cable_Hip_Adduction",
  "Hip_Extension_with_Bands",
  "Monster_Walk",
  // Push
  "Incline_Push-Up",
  "Leverage_Chest_Press",
  "Cable_Chest_Press",
  "Dumbbell_Shoulder_Press",
  "Leverage_Shoulder_Press",
  "Shoulder_Press_-_With_Bands",
  "Side_Lateral_Raise",
  "Seated_Side_Lateral_Raise",
  "Lateral_Raise_-_With_Bands",
  "Front_Dumbbell_Raise",
  // Pull
  "Wide-Grip_Lat_Pulldown",
  "Close-Grip_Front_Lat_Pulldown",
  "Seated_Cable_Rows",
  "Leverage_Iso_Row",
  "Leverage_High_Row",
  "One-Arm_Dumbbell_Row",
  "Straight-Arm_Pulldown",
  "Face_Pull",
  "Cable_Rope_Rear-Delt_Rows",
  "Band_Pull_Apart",
  "Dumbbell_Shrug",
  // Arms
  "Dumbbell_Bicep_Curl",
  "Hammer_Curls",
  "Seated_Dumbbell_Curl",
  "Standing_Biceps_Cable_Curl",
  "Triceps_Pushdown",
  "Triceps_Pushdown_-_Rope_Attachment",
  "Seated_Triceps_Press",
  "Standing_Dumbbell_Triceps_Extension",
  // Core and pelvis
  "Pallof_Press",
  "Standing_Pelvic_Tilt",
  "Cat_Stretch",
  // Mobility and stretching
  "Arm_Circles",
  "Shoulder_Circles",
  "Ankle_Circles",
  "Wrist_Circles",
  "Standing_Hip_Circles",
  "Standing_Hip_Flexors",
  "Calf_Stretch_Hands_Against_Wall",
  "Standing_Soleus_And_Achilles_Stretch",
  "One_Arm_Against_Wall",
  "Upper_Back_Stretch",
  "Shoulder_Stretch",
  "Triceps_Stretch",
  "Overhead_Stretch",
  "Standing_Lateral_Stretch",
  "Dynamic_Chest_Stretch",
  "Elbows_Back",
] as const;

/** Yoga pose slugs (see yoga-poses.ts) */
export const PREGNANCY_FRIENDLY_YOGA = [
  "Yoga_Butterfly_Pose",
  "Yoga_Cat_Pose",
  "Yoga_Cow_Pose",
  "Yoga_Chair_Pose",
  "Yoga_Childs_Pose",
  "Yoga_Low_Lunge",
  "Yoga_Garland_Pose",
  "Yoga_Triangle_Pose",
  "Yoga_Warrior_I",
  "Yoga_Warrior_II",
  "Yoga_Reverse_Warrior",
  "Yoga_Extended_Side_Angle_Pose",
] as const;

const SLUGS = new Set<string>([...PREGNANCY_FRIENDLY_LIBRARY, ...PREGNANCY_FRIENDLY_YOGA]);
export const isPregnancyFriendly = (slug: string) => SLUGS.has(slug);
