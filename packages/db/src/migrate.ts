import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb, type Db } from "./client";

export const MIGRATIONS_FOLDER = new URL("../drizzle", import.meta.url).pathname;

export async function runMigrations(db: Db) {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await runMigrations(createDb());
  console.log("Migrations applied");
  process.exit(0);
}
