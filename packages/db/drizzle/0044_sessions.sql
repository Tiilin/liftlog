ALTER TABLE "routine_exercises" ADD COLUMN "part_id" uuid;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "parts" jsonb;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "type" text;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "part_id" uuid;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "session" jsonb;