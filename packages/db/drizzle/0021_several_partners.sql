-- Several friends on one workout (issue #132). One question per workout and friend, and a workout can
-- be linked with one per friend. The columns only add to the ones for the first friend, which the
-- API that is live during the release and older apps keep using. That API asks friends with
-- ON CONFLICT (workout_id), which fails until the new one is up; it logs that and tries again on the
-- next sync, so no question is lost.
DROP INDEX "partner_sessions_a_idx";--> statement-breakpoint
DROP INDEX "partner_sessions_b_idx";--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" DROP CONSTRAINT "partner_logged_workouts_pkey";--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" ADD CONSTRAINT "partner_logged_workouts_workout_id_partner_id_pk" PRIMARY KEY("workout_id","partner_id");--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "more_partner_sets" jsonb;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "more_partners" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_sessions_pair_idx" ON "partner_sessions" USING btree ("workout_a_id","workout_b_id");--> statement-breakpoint
CREATE INDEX "partner_sessions_workout_b_idx" ON "partner_sessions" USING btree ("workout_b_id");
