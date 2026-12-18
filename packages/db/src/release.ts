// Release step: apply pending migrations, then seed the exercise library if it is empty.
// Run by CI against the target database before Render deploys new code
// (see .github/workflows/ci.yml). Both steps are idempotent.
import { createDb } from "./client";
import { runMigrations } from "./migrate";
import { fetchLibraryRows, libraryExerciseCount, upsertLibraryExercises } from "./seed-exercises";

const db = createDb();
await runMigrations(db);
console.log("Migrations applied");

if ((await libraryExerciseCount(db)) === 0) {
  const n = await upsertLibraryExercises(db, await fetchLibraryRows());
  console.log(`Seeded ${n} library exercises`);
}
process.exit(0);
