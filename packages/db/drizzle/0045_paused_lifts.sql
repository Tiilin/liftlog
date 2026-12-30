-- Paused squat and paused bench press (issue #263), like the exercises in 0031_crossfit.
-- On an empty database this inserts nothing and the seed adds them instead. Rows match
-- toPausedRows(); packages/db/test/migration.test.ts checks that.
INSERT INTO "exercises" ("id", "slug", "name", "primary_muscles", "secondary_muscles", "equipment", "category", "level", "force", "mechanic", "instructions", "tracking_type")
SELECT v.id::uuid, v.slug, v.name, v.primary_muscles, v.secondary_muscles, 'barbell', 'strength', 'intermediate', 'push', 'compound', v.instructions, 'weight_reps'
FROM (VALUES
  ('15efc319-fafa-5553-9621-491b657fe923', 'Paused_Squat', 'Paused Squat', ARRAY['quadriceps'], ARRAY['calves', 'glutes', 'hamstrings', 'lower back'], ARRAY['Squat down as usual, with a weight lighter than your normal squat.', 'Stop at the bottom for 2 seconds. Stay tight and keep your breath held.', 'Stand up without bouncing.']),
  ('c87c5a2a-df03-564d-b136-4f74d66344bd', 'Paused_Bench_Press', 'Paused Bench Press', ARRAY['chest'], ARRAY['shoulders', 'triceps'], ARRAY['Lower the bar to your chest as usual, with a weight lighter than your normal bench press.', 'Hold it still on your chest for 1 to 2 seconds without letting it sink in.', 'Press it up.'])
) AS v(id, slug, name, primary_muscles, secondary_muscles, instructions)
WHERE EXISTS (SELECT 1 FROM "exercises" WHERE "owner_id" IS NULL)
ON CONFLICT ("id") DO NOTHING;
