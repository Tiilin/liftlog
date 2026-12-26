-- Outdoor activities (issue #164): run, walk and mountain bike against the clock.
-- The release step only seeds an empty library, so existing databases get them here. On an empty
-- database this inserts nothing and the seed adds them instead. Rows match toActivityRows();
-- packages/db/test/migration.test.ts checks that.
INSERT INTO "exercises" ("id", "slug", "name", "primary_muscles", "secondary_muscles", "equipment", "category", "level", "force", "mechanic", "instructions", "tracking_type")
SELECT v.id::uuid, v.slug, v.name, ARRAY['quadriceps'], v.secondary_muscles, v.equipment, 'cardio', 'beginner', 'push', 'compound', v.instructions, 'distance_duration'
FROM (VALUES
  ('0c1001a4-5f02-5a69-a4a3-8e044f41669e', 'Running_Outdoor', 'Running, Outdoor', ARRAY['calves', 'glutes', 'hamstrings'], 'body only', ARRAY['Start at a pace where you can still talk.', 'Run tall with relaxed shoulders and land with your foot under your hips.', 'Take short, quick steps instead of reaching forward.', 'Slow down for the last few minutes.']),
  ('bd05efcb-3ff8-5bf9-922e-0bd75dbea9bf', 'Walking_Outdoor', 'Walking, Outdoor', ARRAY['calves', 'glutes', 'hamstrings'], 'body only', ARRAY['Walk tall and let your arms swing.', 'Keep a pace that makes you breathe a little faster.', 'Add hills to make it harder.']),
  ('0cc3c298-b884-59dd-8f05-c05324c8a279', 'Mountain_Biking', 'Mountain Biking', ARRAY['calves', 'forearms', 'glutes', 'hamstrings'], 'other', ARRAY['Set the saddle so your knee is slightly bent at the bottom of the stroke.', 'Stay seated on climbs and pick an easy gear before the hill starts.', 'On descents, stand on level pedals with bent arms and knees and look ahead.', 'Brake before the turn rather than in it.'])
) AS v(id, slug, name, secondary_muscles, equipment, instructions)
WHERE EXISTS (SELECT 1 FROM "exercises" WHERE "owner_id" IS NULL)
ON CONFLICT ("id") DO NOTHING;
