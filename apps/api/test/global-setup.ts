import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { MIGRATIONS_FOLDER, schema } from "@liftlog/db";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { TestProject } from "vitest/node";

// Booting PGlite and running every migration costs a couple of seconds, so do it once per run
// and let each test file start from a copy of the migrated data directory (see db.ts).
export default async function setup(project: TestProject) {
  const pg = new PGlite();
  await migrate(drizzle(pg, { schema }), { migrationsFolder: MIGRATIONS_FOLDER });
  const dump = await pg.dumpDataDir("none");
  await pg.close();

  const dir = await mkdtemp(join(tmpdir(), "liftlog-api-test-"));
  const file = join(dir, "migrated.tar");
  await writeFile(file, Buffer.from(await dump.arrayBuffer()));
  project.provide("migratedDbDump", file);

  return () => rm(dir, { recursive: true, force: true });
}

