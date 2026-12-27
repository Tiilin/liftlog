-- Pool and open water swims (issue #195), activities like those in 0025_activities.
-- On an empty database this inserts nothing and the seed adds them instead. Rows match
-- toActivityRows(); packages/db/test/migration.test.ts checks that.
INSERT INTO "exercises" ("id", "slug", "name", "primary_muscles", "secondary_muscles", "equipment", "category", "level", "force", "mechanic", "instructions", "tracking_type")
SELECT v.id::uuid, v.slug, v.name, ARRAY['lats'], ARRAY['shoulders', 'triceps', 'calves'], 'other', 'cardio', 'beginner', 'pull', 'compound', v.instructions, 'distance_duration'
FROM (VALUES
  ('5db6b76c-8137-5632-b178-dcaba8248982', 'Swimming_Pool', 'Swimming, Pool', ARRAY['Warm up with a few easy lengths.', 'Keep your body long and flat near the surface.', 'Breathe out under water, so you only breathe in when you turn your head.', 'Rest at the wall when your technique slips.']),
  ('4a3dcd22-bb6e-5a0c-9e3d-288654464e57', 'Swimming_Open_Water', 'Swimming, Open Water', ARRAY['Wear a bright cap, tow a float and never swim alone.', 'Get used to the cold before you start swimming.', 'Look up every few strokes to keep your direction.', 'Follow the shore instead of heading straight out.'])
) AS v(id, slug, name, instructions)
WHERE EXISTS (SELECT 1 FROM "exercises" WHERE "owner_id" IS NULL)
ON CONFLICT ("id") DO NOTHING;
