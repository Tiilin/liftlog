CREATE TABLE "partner_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workout_a_id" uuid NOT NULL,
	"workout_b_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "friendships" ADD COLUMN "partner_requested_by" text;--> statement-breakpoint
ALTER TABLE "friendships" ADD COLUMN "partner_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "partner_user_id" text;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "partner_name" text;--> statement-breakpoint
ALTER TABLE "partner_sessions" ADD CONSTRAINT "partner_sessions_workout_a_id_workouts_id_fk" FOREIGN KEY ("workout_a_id") REFERENCES "public"."workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_sessions" ADD CONSTRAINT "partner_sessions_workout_b_id_workouts_id_fk" FOREIGN KEY ("workout_b_id") REFERENCES "public"."workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_sessions_a_idx" ON "partner_sessions" USING btree ("workout_a_id");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_sessions_b_idx" ON "partner_sessions" USING btree ("workout_b_id");