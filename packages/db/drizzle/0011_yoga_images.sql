-- CC0 illustrations for the yoga poses that have one (issue #54), committed under
-- assets/exercises/yoga/ and served via jsDelivr. The release step only seeds an empty
-- library, so existing rows are updated here; bumping updated_at lets clients pull just these.
UPDATE "exercises" AS e
SET "image_paths" = ARRAY[v.path], "updated_at" = now()
FROM (VALUES
  ('Yoga_Bow_Pose', 'yoga/Yoga_Bow_Pose.svg'),
  ('Yoga_Camel_Pose', 'yoga/Yoga_Camel_Pose.svg'),
  ('Yoga_Cat_Pose', 'yoga/Yoga_Cat_Pose.svg'),
  ('Yoga_Cow_Pose', 'yoga/Yoga_Cow_Pose.svg'),
  ('Yoga_Childs_Pose', 'yoga/Yoga_Childs_Pose.svg'),
  ('Yoga_Corpse_Pose', 'yoga/Yoga_Corpse_Pose.svg'),
  ('Yoga_Crescent_Lunge', 'yoga/Yoga_Crescent_Lunge.svg'),
  ('Yoga_Downward_Facing_Dog', 'yoga/Yoga_Downward_Facing_Dog.svg'),
  ('Yoga_Forward_Bend_with_Shoulder_Opener', 'yoga/Yoga_Forward_Bend_with_Shoulder_Opener.svg'),
  ('Yoga_Half_Moon_Pose', 'yoga/Yoga_Half_Moon_Pose.svg'),
  ('Yoga_Handstand', 'yoga/Yoga_Handstand.svg'),
  ('Yoga_Low_Lunge', 'yoga/Yoga_Low_Lunge.svg'),
  ('Yoga_King_Pigeon_Pose', 'yoga/Yoga_King_Pigeon_Pose.svg'),
  ('Yoga_Plank_Pose', 'yoga/Yoga_Plank_Pose.svg'),
  ('Yoga_Plow_Pose', 'yoga/Yoga_Plow_Pose.svg'),
  ('Yoga_Pyramid_Pose', 'yoga/Yoga_Pyramid_Pose.svg'),
  ('Yoga_Seated_Forward_Bend', 'yoga/Yoga_Seated_Forward_Bend.svg'),
  ('Yoga_Shoulder_Stand', 'yoga/Yoga_Shoulder_Stand.svg'),
  ('Yoga_Side_Plank_Pose', 'yoga/Yoga_Side_Plank_Pose.svg'),
  ('Yoga_Splits', 'yoga/Yoga_Splits.svg'),
  ('Yoga_Crescent_Moon_Pose', 'yoga/Yoga_Crescent_Moon_Pose.svg'),
  ('Yoga_Seated_Wide_Angle_Forward_Bend', 'yoga/Yoga_Seated_Wide_Angle_Forward_Bend.svg'),
  ('Yoga_Triangle_Pose', 'yoga/Yoga_Triangle_Pose.svg'),
  ('Yoga_Upward_Facing_Dog', 'yoga/Yoga_Upward_Facing_Dog.svg'),
  ('Yoga_Warrior_I', 'yoga/Yoga_Warrior_I.svg'),
  ('Yoga_Warrior_II', 'yoga/Yoga_Warrior_II.svg'),
  ('Yoga_Warrior_III', 'yoga/Yoga_Warrior_III.svg'),
  ('Yoga_Wheel_Pose', 'yoga/Yoga_Wheel_Pose.svg'),
  ('Yoga_Wild_Thing', 'yoga/Yoga_Wild_Thing.svg')
) AS v(slug, path)
WHERE e."slug" = v.slug AND e."owner_id" IS NULL;
