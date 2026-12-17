ALTER TABLE "routine_exercise_targets" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "routine_exercises" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_exercises" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "synced_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "routine_exercise_targets_user_synced_idx" ON "routine_exercise_targets" USING btree ("user_id","synced_at");--> statement-breakpoint
CREATE INDEX "routine_exercises_user_synced_idx" ON "routine_exercises" USING btree ("user_id","synced_at");--> statement-breakpoint
CREATE INDEX "routines_user_synced_idx" ON "routines" USING btree ("user_id","synced_at");--> statement-breakpoint
CREATE INDEX "workout_exercises_user_synced_idx" ON "workout_exercises" USING btree ("user_id","synced_at");--> statement-breakpoint
CREATE INDEX "workout_sets_user_synced_idx" ON "workout_sets" USING btree ("user_id","synced_at");--> statement-breakpoint
CREATE INDEX "workouts_user_synced_idx" ON "workouts" USING btree ("user_id","synced_at");