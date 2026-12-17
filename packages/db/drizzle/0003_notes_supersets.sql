ALTER TABLE "routine_exercises" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "routine_exercises" ADD COLUMN "superset_group" integer;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "superset_group" integer;