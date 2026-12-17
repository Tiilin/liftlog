import { exerciseListResponseSchema } from "@liftlog/shared";
import type { LiftlogDB } from "./db";

const VERSION_KEY = "exercises.version";
const CHECKED_KEY = "exercises.checkedAt";
/** The library rarely changes; check at most once a day (SPEC: bandwidth rules). */
export const EXERCISE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface SyncResult {
  skipped: boolean;
  updated: number;
  removed: number;
}

/** Incrementally pull exercises into IndexedDB. Safe to call often. */
export async function syncExercises(
  db: LiftlogDB,
  fetchFn: FetchLike = (i, init) => fetch(i, init),
  now: () => number = Date.now,
  force = false,
): Promise<SyncResult> {
  const [version, checkedAt, count] = await Promise.all([
    db.meta.get(VERSION_KEY),
    db.meta.get(CHECKED_KEY),
    db.exercises.count(),
  ]);

  const fresh = checkedAt && now() - Number(checkedAt.value) < EXERCISE_CHECK_INTERVAL_MS;
  if (!force && count > 0 && fresh) return { skipped: true, updated: 0, removed: 0 };

  const since = count > 0 && version ? `?since=${encodeURIComponent(version.value)}` : "";
  const res = await fetchFn(`/api/exercises${since}`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Exercise sync failed: ${res.status}`);
  const body = exerciseListResponseSchema.parse(await res.json());

  const deleted = body.exercises.filter((e) => e.deletedAt !== null).map((e) => e.id);
  const live = body.exercises.filter((e) => e.deletedAt === null);

  await db.transaction("rw", db.exercises, db.meta, async () => {
    if (live.length) await db.exercises.bulkPut(live);
    if (deleted.length) await db.exercises.bulkDelete(deleted);
    await db.meta.put({ key: VERSION_KEY, value: body.version });
    await db.meta.put({ key: CHECKED_KEY, value: String(now()) });
  });

  return { skipped: false, updated: live.length, removed: deleted.length };
}
