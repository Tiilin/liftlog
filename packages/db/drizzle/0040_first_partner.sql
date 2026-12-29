-- Issue #144, step 1. The first friend tagged on a workout moves in with the others, and so do their numbers.
-- synced_at makes phones pull the changed rows; updated_at stays, so a newer edit on a phone still wins.
-- The old columns keep their values: the code live during the release reads both and shows nobody twice.
-- The snapshot already leaves them out, but they are dropped in the next migration, since that code names them in inserts.
UPDATE "workouts" SET
  "more_partners" = jsonb_build_array(
    jsonb_build_object('userId', "partner_user_id", 'name', coalesce("partner_name", 'partner'))
      || CASE WHEN "log_for_partner" THEN '{"log": true}'::jsonb ELSE '{}'::jsonb END
  ) || coalesce((
    SELECT jsonb_agg(p ORDER BY i) FROM jsonb_array_elements("more_partners") WITH ORDINALITY AS x(p, i)
    WHERE p->>'userId' IS DISTINCT FROM "partner_user_id"
  ), '[]'::jsonb),
  "synced_at" = clock_timestamp()
WHERE "partner_user_id" IS NOT NULL;--> statement-breakpoint
UPDATE "workout_sets" AS s SET
  "more_partner_sets" = coalesce(s."more_partner_sets", '{}'::jsonb)
    || jsonb_build_object(w."partner_user_id", jsonb_build_object('weightKg', s."partner_weight_kg", 'reps', s."partner_reps")),
  "synced_at" = clock_timestamp()
FROM "workout_exercises" AS we
JOIN "workouts" AS w ON w."id" = we."workout_id"
WHERE we."id" = s."workout_exercise_id" AND w."partner_user_id" IS NOT NULL
  AND (s."partner_weight_kg" IS NOT NULL OR s."partner_reps" IS NOT NULL);
