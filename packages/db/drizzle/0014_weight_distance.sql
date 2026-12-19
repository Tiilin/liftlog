-- New "Weight & distance" tracking type for carries and sled work (issue #47).
-- Postgres won't let a transaction use an enum value it just added with
-- ALTER TYPE ... ADD VALUE, and drizzle runs all pending migrations in one
-- transaction, so the type is rebuilt instead: a type created in the same
-- transaction can be used right away. Same name and the old values, so the code
-- in prod keeps working while Render deploys.
ALTER TYPE "public"."tracking_type" RENAME TO "tracking_type_old";--> statement-breakpoint
CREATE TYPE "public"."tracking_type" AS ENUM('weight_reps', 'reps_only', 'duration', 'distance_duration', 'weight_distance');--> statement-breakpoint
ALTER TABLE "exercises" ALTER COLUMN "tracking_type" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "exercises" ALTER COLUMN "tracking_type" SET DATA TYPE "public"."tracking_type" USING "tracking_type"::text::"public"."tracking_type";--> statement-breakpoint
ALTER TABLE "exercises" ALTER COLUMN "tracking_type" SET DEFAULT 'weight_reps';--> statement-breakpoint
ALTER TABLE "exercise_prefs" ALTER COLUMN "tracking_type" SET DATA TYPE "public"."tracking_type" USING "tracking_type"::text::"public"."tracking_type";--> statement-breakpoint
DROP TYPE "public"."tracking_type_old";--> statement-breakpoint
-- Library carries and sled work now default to it. Bumping updated_at lets
-- clients pull just these rows; users' own "Log as" choices (exercise_prefs)
-- are not touched.
UPDATE "exercises" SET "tracking_type" = 'weight_distance', "updated_at" = now()
WHERE "owner_id" IS NULL AND "slug" IN (
  'Farmers_Walk', 'Yoke_Walk', 'Rickshaw_Carry', 'Sled_Push', 'Sled_Drag_-_Harness', 'Backward_Drag',
  'Bear_Crawl_Sled_Drags', 'Forward_Drag_with_Press', 'Sled_Overhead_Backward_Walk', 'Prowler_Sprint'
);
