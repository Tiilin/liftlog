-- Issue #144, step 2. Moved into more_partners and more_partner_sets by 0040; the code stopped naming them in that release.
-- Written by hand: the snapshot of 0040 already leaves these columns out.
ALTER TABLE "workout_sets" DROP COLUMN "partner_weight_kg";--> statement-breakpoint
ALTER TABLE "workout_sets" DROP COLUMN "partner_reps";--> statement-breakpoint
ALTER TABLE "workouts" DROP COLUMN "partner_user_id";--> statement-breakpoint
ALTER TABLE "workouts" DROP COLUMN "partner_name";--> statement-breakpoint
ALTER TABLE "workouts" DROP COLUMN "log_for_partner";
