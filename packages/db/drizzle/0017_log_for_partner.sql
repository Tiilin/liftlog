CREATE TABLE "partner_logged_workouts" (
	"workout_id" uuid PRIMARY KEY NOT NULL,
	"partner_id" text NOT NULL,
	"partner_workout_id" uuid,
	"conflict_workout_id" uuid,
	"asked_at" timestamp with time zone,
	"answer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "friendships" ADD COLUMN "requester_may_log_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "friendships" ADD COLUMN "addressee_may_log_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "partner_weight_kg" real;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "partner_reps" integer;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "log_for_partner" boolean;--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" ADD CONSTRAINT "partner_logged_workouts_workout_id_workouts_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" ADD CONSTRAINT "partner_logged_workouts_partner_id_user_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" ADD CONSTRAINT "partner_logged_workouts_partner_workout_id_workouts_id_fk" FOREIGN KEY ("partner_workout_id") REFERENCES "public"."workouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" ADD CONSTRAINT "partner_logged_workouts_conflict_workout_id_workouts_id_fk" FOREIGN KEY ("conflict_workout_id") REFERENCES "public"."workouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_logged_workouts_partner_idx" ON "partner_logged_workouts" USING btree ("partner_id");