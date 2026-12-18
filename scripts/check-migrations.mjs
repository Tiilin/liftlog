/* global URL, console, process */
// Guards the Drizzle migration history against problems from parallel branches.
//
// Drizzle's migrator only applies a migration whose journal timestamp ("when") is newer
// than the last migration applied to the database. A migration generated on a branch
// before another branch's migration was merged would therefore be skipped silently.
// This check fails unless idx and timestamps are strictly increasing, tags are unique,
// and every journal entry has its SQL file and snapshot (and vice versa).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../packages/db/drizzle/", import.meta.url).pathname;
const journal = JSON.parse(readFileSync(join(dir, "meta/_journal.json"), "utf8"));
const errors = [];

const sqlFiles = new Set(readdirSync(dir).filter((f) => f.endsWith(".sql")));
const snapshots = new Set(readdirSync(join(dir, "meta")).filter((f) => f.endsWith("_snapshot.json")));
const prefixes = new Set();

journal.entries.forEach((entry, i) => {
  const prev = journal.entries[i - 1];
  const prefix = entry.tag.slice(0, 4);
  if (entry.idx !== i) errors.push(`${entry.tag}: idx is ${entry.idx}, expected ${i}`);
  if (prefix !== String(i).padStart(4, "0")) errors.push(`${entry.tag}: tag should start with ${String(i).padStart(4, "0")}`);
  if (prefixes.has(prefix)) errors.push(`${entry.tag}: duplicate migration number ${prefix}`);
  prefixes.add(prefix);
  if (prev && entry.when <= prev.when) {
    errors.push(`${entry.tag}: timestamp is not newer than ${prev.tag}; regenerate it after rebasing on main`);
  }
  if (!sqlFiles.delete(`${entry.tag}.sql`)) errors.push(`${entry.tag}: missing ${entry.tag}.sql`);
  if (!snapshots.delete(`${prefix}_snapshot.json`)) errors.push(`${entry.tag}: missing meta/${prefix}_snapshot.json`);
});

for (const f of sqlFiles) errors.push(`${f}: not listed in meta/_journal.json`);
for (const f of snapshots) errors.push(`meta/${f}: not listed in meta/_journal.json`);

if (errors.length) {
  console.error("Migration history check failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`Migration history OK (${journal.entries.length} migrations)`);
