// Release step: apply pending migrations, then seed the exercise library if it is empty.
// Run by CI against the target database before Render deploys new code
// (see .github/workflows/ci.yml). Both steps are idempotent.
import { createDb } from "./client";
import { runMigrations } from "./migrate";
import { existsSync } from "node:fs";
import { applyPrivateImages, loadPrivateImages } from "./private-images";
import { fetchLibraryRows, libraryExerciseCount, upsertLibraryExercises } from "./seed-exercises";

const db = createDb();
await runMigrations(db);
console.log("Migrations applied");

if ((await libraryExerciseCount(db)) === 0) {
  const n = await upsertLibraryExercises(db, await fetchLibraryRows());
  console.log(`Seeded ${n} library exercises`);
}
// Licensed images from the private assets repo, checked out by CI (see private-images.ts).
const assets = process.env.PRIVATE_ASSETS_DIR;
if (assets && existsSync(assets)) {
  const n = await applyPrivateImages(db, loadPrivateImages(assets));
  console.log(`Private images: ${n} exercises updated`);
} else {
  console.log("Private images: no PRIVATE_ASSETS_DIR, skipped");
}
process.exit(0);
