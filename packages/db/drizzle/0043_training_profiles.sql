CREATE TABLE "training_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"profile" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training_profiles" ADD CONSTRAINT "training_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_profiles_user_synced_idx" ON "training_profiles" USING btree ("user_id","synced_at");--> statement-breakpoint
-- Cross-country and roller skiing (issue #216), activities like those in 0025_activities.
-- On an empty database this inserts nothing and the seed adds them instead. Rows match
-- toActivityRows(); packages/db/test/migration.test.ts checks that.
INSERT INTO "exercises" ("id", "slug", "name", "primary_muscles", "secondary_muscles", "equipment", "category", "level", "force", "mechanic", "instructions", "tracking_type")
SELECT v.id::uuid, v.slug, v.name, ARRAY['quadriceps'], ARRAY['calves', 'glutes', 'hamstrings', 'lats', 'shoulders', 'triceps'], 'other', 'cardio', 'beginner', 'push', 'compound', v.instructions, 'distance_duration'
FROM (VALUES
  ('41b620d4-a85f-5412-9011-eef91d5e68ef', 'Cross_Country_Skiing', 'Cross-Country Skiing', ARRAY['Start easy until you are warm.', 'Keep your weight over one ski at a time and let it glide.', 'Push the poles past your hips and swing the arms forward again relaxed.', 'Shorten the steps uphill instead of pushing harder.']),
  ('2e5ddbfe-0ed5-5661-add1-cc64bf2e0358', 'Roller_Skiing', 'Roller Skiing', ARRAY['Wear a helmet and gloves, and pick a flat, quiet road with good asphalt.', 'Learn to brake before you go anywhere with hills.', 'Keep your weight over one ski at a time, as on snow.', 'Push the poles past your hips and keep the tips sharp.'])
) AS v(id, slug, name, instructions)
WHERE EXISTS (SELECT 1 FROM "exercises" WHERE "owner_id" IS NULL)
ON CONFLICT ("id") DO NOTHING;
