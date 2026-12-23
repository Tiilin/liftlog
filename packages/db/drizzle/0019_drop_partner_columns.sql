-- Issue #117, step 2. Unused since issue #116; the code stopped naming them in the release before this one.
-- Written by hand: the snapshot of 0018 already leaves these columns out. Their foreign keys go with them.
ALTER TABLE "friendships" DROP COLUMN "partner_requested_by";--> statement-breakpoint
ALTER TABLE "friendships" DROP COLUMN "partner_accepted_at";--> statement-breakpoint
ALTER TABLE "friendships" DROP COLUMN "requester_may_log_at";--> statement-breakpoint
ALTER TABLE "friendships" DROP COLUMN "addressee_may_log_at";--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" DROP COLUMN "partner_workout_id";--> statement-breakpoint
ALTER TABLE "partner_logged_workouts" DROP COLUMN "conflict_workout_id";
