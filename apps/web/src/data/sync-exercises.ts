import { exerciseListResponseSchema, type Exercise } from "@liftlog/shared";
import type { LiftlogDB } from "./db";
import { putRemoteExercises } from "./sync";

const VERSION_KEY = "exercises.version";
const CHECKED_KEY = "exercises.checkedAt";
/** The app build that made the last check. A new build checks again at once. */
const CHECKED_BUILD_KEY = "exercises.checkedBuild";
/** The library rarely changes; check at most once a day (SPEC: bandwidth rules). */
export const EXERCISE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

declare const __APP_BUILD__: string | undefined;
/**
 * Set by Vite at build time. CI migrates the database before Render deploys new code,
 * so a new build is the moment a data migration (e.g. new library rows or flags) is live.
 */
export const APP_BUILD = typeof __APP_BUILD__ === "string" ? __APP_BUILD__ : "dev";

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
  build: string = APP_BUILD,
): Promise<SyncResult> {
  const [version, checkedAt, checkedBuild, count] = await Promise.all([
    db.meta.get(VERSION_KEY),
    db.meta.get(CHECKED_KEY),
    db.meta.get(CHECKED_BUILD_KEY),
    db.exercises.count(),
  ]);

  const fresh =
    checkedAt && checkedBuild?.value === build && now() - Number(checkedAt.value) < EXERCISE_CHECK_INTERVAL_MS;
  if (!force && count > 0 && fresh) return { skipped: true, updated: 0, removed: 0 };

  const since = count > 0 && version ? `?since=${encodeURIComponent(version.value)}` : "";
  const res = await fetchFn(`/api/exercises${since}`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Exercise sync failed: ${res.status}`);
  const body = exerciseListResponseSchema.parse(await res.json());

  // A deleted own exercise stays, marked as deleted: past workouts and routines need its name.
  const gone = (e: Exercise) => e.deletedAt !== null && !e.isCustom;
  const deleted = body.exercises.filter(gone).map((e) => e.id);
  const live = body.exercises.filter((e) => !gone(e));

  await db.transaction("rw", db.exercises, db.meta, async () => {
    if (live.length) await putRemoteExercises(db, live);
    if (deleted.length) await db.exercises.bulkDelete(deleted);
    await db.meta.put({ key: VERSION_KEY, value: body.version });
    await db.meta.put({ key: CHECKED_KEY, value: String(now()) });
    await db.meta.put({ key: CHECKED_BUILD_KEY, value: build });
  });

  return { skipped: false, updated: live.length, removed: deleted.length };
}
