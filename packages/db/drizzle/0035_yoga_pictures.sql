-- The app draws every yoga pose since #179, so their pictures are no longer shown (issue #180).
-- Bumping updated_at lets phones pull just these rows and drop the pictures they have stored.
UPDATE "exercises"
SET "image_paths" = '{}', "updated_at" = now()
WHERE "category" = 'yoga' AND "owner_id" IS NULL AND cardinality("image_paths") > 0;
