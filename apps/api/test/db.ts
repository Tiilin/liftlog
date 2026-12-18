import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { schema } from "@liftlog/db";
import { drizzle } from "drizzle-orm/pglite";
import { inject } from "vitest";

/** A fresh in-memory database with all migrations applied, loaded from the dump made in global-setup.ts. */
export async function migratedDb() {
  const dump = await readFile(inject("migratedDbDump"));
  return drizzle(new PGlite({ loadDataDir: new Blob([dump]) }), { schema });
}

declare module "vitest" {
  export interface ProvidedContext {
    migratedDbDump: string;
  }
}
