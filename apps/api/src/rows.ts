import { getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

/**
 * Shared rows (packages/shared) carry timestamps as ISO strings; Drizzle wants Dates.
 * The timestamp columns are read from the table schema, so a new column needs no list.
 */
const cache = new WeakMap<PgTable, ReadonlySet<string>>();

export function dateColumns(table: PgTable): ReadonlySet<string> {
  let cols = cache.get(table);
  if (!cols) {
    cols = new Set(
      Object.entries(getTableColumns(table))
        .filter(([, col]) => col.dataType === "date")
        .map(([key]) => key),
    );
    cache.set(table, cols);
  }
  return cols;
}

/** Copy of `row` with ISO strings in timestamp columns turned into Dates. */
export function toDbRow(table: PgTable, row: object): Record<string, unknown> {
  const dates = dateColumns(table);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = dates.has(k) && typeof v === "string" ? new Date(v) : v;
  return out;
}

/** A row of a synced table as the app gets it: dates as ISO strings, without the server's own `syncedAt`. */
export const fromDb = (row: Record<string, unknown>) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "syncedAt") continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
};
