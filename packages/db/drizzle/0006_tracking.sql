CREATE TABLE "exercise_prefs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"exercise_id" uuid NOT NULL,
	"tracking_type" "tracking_type",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "routine_exercise_targets" ADD COLUMN "target_duration_seconds" integer;--> statement-breakpoint
ALTER TABLE "routine_exercise_targets" ADD COLUMN "target_distance_m" real;--> statement-breakpoint
ALTER TABLE "exercise_prefs" ADD CONSTRAINT "exercise_prefs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_prefs" ADD CONSTRAINT "exercise_prefs_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_prefs_user_updated_idx" ON "exercise_prefs" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "exercise_prefs_user_synced_idx" ON "exercise_prefs" USING btree ("user_id","synced_at");