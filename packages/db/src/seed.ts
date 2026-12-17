import { createDb } from "./client";
import { fetchLibraryRows, upsertLibraryExercises } from "./seed-exercises";

const n = await upsertLibraryExercises(createDb(), await fetchLibraryRows());
console.log(`Seeded ${n} exercises`);
process.exit(0);
