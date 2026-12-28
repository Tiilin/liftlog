-- Library clean-up (issue #210): duplicates and swim strokes give way to one exercise each. The list matches
-- REPLACED_EXERCISES; packages/db/test/migration.test.ts checks that. On an empty database this does nothing.
CREATE TEMPORARY TABLE "_library_cleanup" ON COMMIT DROP AS
SELECT o."id" AS "old_id", n."id" AS "new_id"
FROM (VALUES
  ('Cable_Rope_Overhead_Triceps_Extension', 'Triceps_Overhead_Extension_with_Rope'),
  ('Rope_Crunch', 'Cable_Crunch'),
  ('Push-Ups_With_Feet_Elevated', 'Decline_Push-Up'),
  ('Incline_Push-Up_Medium', 'Incline_Push-Up'),
  ('Incline_Dumbbell_Bench_With_Palms_Facing_In', 'Hammer_Grip_Incline_DB_Bench_Press'),
  ('Neck_Press', 'Barbell_Guillotine_Bench_Press'),
  ('Flat_Bench_Leg_Pull-In', 'Leg_Pull-In'),
  ('Seated_Flat_Bench_Leg_Pull-In', 'Seated_Leg_Tucks'),
  ('Seated_Dumbbell_Press', 'Dumbbell_Shoulder_Press'),
  ('Seated_Barbell_Military_Press', 'Barbell_Shoulder_Press'),
  ('Bent_Over_One-Arm_Long_Bar_Row', 'One-Arm_Long_Bar_Row'),
  ('Inverted_Row_with_Straps', 'Suspended_Row'),
  ('Parallel_Bar_Dip', 'Dips_-_Triceps_Version'),
  ('High_Cable_Curls', 'Overhead_Cable_Curl'),
  ('Standing_One-Arm_Dumbbell_Triceps_Extension', 'Dumbbell_One-Arm_Triceps_Extension'),
  ('Lying_Triceps_Press', 'EZ-Bar_Skullcrusher'),
  ('Dumbbell_Lying_Rear_Lateral_Raise', 'Lying_Rear_Delt_Raise'),
  ('Jogging_Treadmill', 'Running_Treadmill'),
  ('Step_Mill', 'Stairmaster'),
  ('Swimming_Freestyle', 'Swimming_Pool'),
  ('Swimming_Backstroke', 'Swimming_Pool'),
  ('Swimming_Breaststroke', 'Swimming_Pool'),
  ('Swimming_Butterfly', 'Swimming_Pool'),
  ('Kickboard_Swimming', 'Swimming_Pool')
) AS v(old_slug, new_slug)
JOIN "exercises" o ON o."slug" = v.old_slug AND o."owner_id" IS NULL AND NOT o."is_custom"
JOIN "exercises" n ON n."slug" = v.new_slug AND n."owner_id" IS NULL AND NOT n."is_custom";--> statement-breakpoint
-- What users have logged and planned moves along, so progress and records stay in one place.
UPDATE "workout_exercises" r SET "exercise_id" = m."new_id", "updated_at" = now(), "synced_at" = now()
FROM "_library_cleanup" m WHERE r."exercise_id" = m."old_id";--> statement-breakpoint
UPDATE "routine_exercises" r SET "exercise_id" = m."new_id", "updated_at" = now(), "synced_at" = now()
FROM "_library_cleanup" m WHERE r."exercise_id" = m."old_id";--> statement-breakpoint
-- One goal and one "Log as" per exercise: a choice already made for the exercise that stays wins.
UPDATE "exercise_goals" r SET "deleted_at" = now(), "updated_at" = now(), "synced_at" = now()
FROM "_library_cleanup" m
WHERE r."exercise_id" = m."old_id" AND r."deleted_at" IS NULL
  AND EXISTS (SELECT 1 FROM "exercise_goals" k WHERE k."user_id" = r."user_id" AND k."exercise_id" = m."new_id" AND k."deleted_at" IS NULL);--> statement-breakpoint
UPDATE "exercise_goals" r SET "exercise_id" = m."new_id", "updated_at" = now(), "synced_at" = now()
FROM "_library_cleanup" m WHERE r."exercise_id" = m."old_id" AND r."deleted_at" IS NULL;--> statement-breakpoint
UPDATE "exercise_prefs" r SET "deleted_at" = now(), "updated_at" = now(), "synced_at" = now()
FROM "_library_cleanup" m
WHERE r."exercise_id" = m."old_id" AND r."deleted_at" IS NULL
  AND EXISTS (SELECT 1 FROM "exercise_prefs" k WHERE k."user_id" = r."user_id" AND k."exercise_id" = m."new_id" AND k."deleted_at" IS NULL);--> statement-breakpoint
UPDATE "exercise_prefs" r SET "exercise_id" = m."new_id", "updated_at" = now(), "synced_at" = now()
FROM "_library_cleanup" m WHERE r."exercise_id" = m."old_id" AND r."deleted_at" IS NULL;--> statement-breakpoint
UPDATE "exercises" e SET "deleted_at" = now(), "updated_at" = now()
FROM "_library_cleanup" m WHERE e."id" = m."old_id" AND e."deleted_at" IS NULL;--> statement-breakpoint
-- It takes over from Seated Dumbbell Press, which was on the list.
UPDATE "exercises" SET "pregnancy_friendly" = true, "updated_at" = now()
WHERE "slug" = 'Dumbbell_Shoulder_Press' AND "owner_id" IS NULL AND NOT "pregnancy_friendly";
