-- Issue #117, step 1. Workouts the server created for a partner before issue #116 need no answer. The code
-- used to read that from "partner_workout_id"; now such rows get an answer like any other.
-- The snapshot already leaves out the unused columns, but they are dropped in the next migration: CI migrates
-- before Render deploys, and the code running until then still names them.
UPDATE "partner_logged_workouts" SET "answer" = 'theirs' WHERE "partner_workout_id" IS NOT NULL AND "answer" IS NULL;
