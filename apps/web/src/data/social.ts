import { FEED_DAYS, profileSettingsSchema, type ProfileSettings, type ProfileSummary } from "@liftlog/shared";
import { placeFinder } from "./place-rows";
import { useLiveQuery } from "dexie-react-hooks";
import { createApi, type Fetch } from "./api";
import { computeAchievements, isNews, recentlyUnlocked } from "./achievements";
import type { LiftlogDB } from "./db";
import { sharedTrees } from "./tree-rings";
import { localDayKey, weekStart, weekStreak, weeklyBuckets, workoutFacts, type WorkoutFacts } from "./profile-stats";
import { DEFAULT_WEEKLY_GOAL, shareProfile, shareRecords, weeklyGoal } from "./settings";

/**
 * Sharing with friends. Settings live on the account (so the weekly goal follows you between
 * devices) with a local copy in `meta` for offline use. The summary friends see is computed here,
 * from the same numbers as your own profile, and published after a sync when it changed.
 */

const SETTINGS_DIRTY = "social.settingsDirty";
const SETTINGS_SYNCED = "social.settingsSynced";
const PUBLISHED = "social.published";
/** Bumped on every local change, so an answer fetched before the change can't overwrite it. */
const VERSION = "social.settingsVersion";

export async function readSettings(db: LiftlogDB): Promise<ProfileSettings> {
  const [goal, share, records] = await Promise.all([weeklyGoal.get(db), shareProfile.get(db), shareRecords.get(db)]);
  return { weeklyGoal: goal, shareProfile: share, shareRecords: records };
}

/** Call inside a `meta` transaction, so the three land together. */
async function writeLocal(db: LiftlogDB, s: ProfileSettings) {
  await weeklyGoal.set(s.weeklyGoal, db);
  await shareProfile.set(s.shareProfile, db);
  await shareRecords.set(s.shareRecords, db);
}

export function useSharingSettings(db: LiftlogDB): ProfileSettings {
  return useLiveQuery(() => readSettings(db), [db], { weeklyGoal: DEFAULT_WEEKLY_GOAL, shareProfile: true, shareRecords: true });
}

/** Change settings: applies locally at once, then saves to the account (retried on the next sync if offline). */
export async function updateSettings(db: LiftlogDB, patch: Partial<ProfileSettings>, fetchFn?: Fetch) {
  // One transaction, so syncSettings can't write the account's values between this write and the
  // version bump it checks (it would overwrite the change and then upload the old value).
  await db.transaction("rw", db.meta, async () => {
    const next = { ...(await readSettings(db)), ...patch };
    next.weeklyGoal = Math.min(7, Math.max(1, Math.round(next.weeklyGoal)));
    await writeLocal(db, next);
    await db.meta.bulkPut([
      { key: SETTINGS_DIRTY, value: "1" },
      { key: VERSION, value: String(Number((await db.meta.get(VERSION))?.value ?? 0) + 1) },
    ]);
  });
  await pushSettings(db, fetchFn).catch(() => undefined);
}

async function pushSettings(db: LiftlogDB, fetchFn?: Fetch) {
  const [version, settings] = await db.transaction("r", db.meta, async () => [(await db.meta.get(VERSION))?.value, await readSettings(db)] as const);
  await createApi(fetchFn).send("PUT", "/api/profile/settings", settings);
  await db.transaction("rw", db.meta, async () => {
    // A change made while this was in flight is still unsaved: keep it marked dirty.
    if ((await db.meta.get(VERSION))?.value === version) await db.meta.delete(SETTINGS_DIRTY);
    await db.meta.put({ key: SETTINGS_SYNCED, value: "1" });
  });
}

/**
 * Bring settings in line with the account. Local changes not yet saved win; the very first time a
 * device does this, its existing local goal is uploaded rather than overwritten by the default.
 */
export async function syncSettings(db: LiftlogDB, fetchFn?: Fetch) {
  // Read together: a change landing between the dirty check and the version read would otherwise
  // look already saved, and the account's older values would overwrite it.
  const [dirty, synced, hasLocalGoal, before] = await db.transaction("r", db.meta, async () => [
    await db.meta.get(SETTINGS_DIRTY),
    await db.meta.get(SETTINGS_SYNCED),
    !!(await db.meta.get(weeklyGoal.key)),
    (await db.meta.get(VERSION))?.value,
  ] as const);
  if (dirty || (!synced && hasLocalGoal)) return pushSettings(db, fetchFn);
  const remote = await createApi(fetchFn).get("/api/profile/settings", profileSettingsSchema);
  await db.transaction("rw", db.meta, async () => {
    if ((await db.meta.get(VERSION))?.value !== before) return; // changed here meanwhile; that change is being saved
    await writeLocal(db, remote);
    await db.meta.put({ key: SETTINGS_SYNCED, value: "1" });
  });
}

/** "18:20" */
const localTime = (iso: string) => {
  const d = new Date(iso);
  return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
};

/** Top muscle groups of a workout, e.g. "Chest & Triceps". */
export function muscleLabel(f: Pick<WorkoutFacts, "muscleSets">): string {
  const top = Object.entries(f.muscleSets)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([m]) => m.charAt(0).toUpperCase() + m.slice(1));
  return top.join(" & ") || "Workout";
}

export async function buildSummary(db: LiftlogDB, userId: string, settings: ProfileSettings, now = new Date()): Promise<ProfileSummary> {
  const facts = await workoutFacts(db, userId); // newest first
  const goal = settings.weeklyGoal;
  const monday = weekStart(now);
  const thisWeek = facts.filter((f) => new Date(f.workout.startedAt) >= monday).length;
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const achievements = computeAchievements(facts, goal);
  const unlocked = recentlyUnlocked(achievements);

  const last = facts[0];
  const since = now.getTime() - FEED_DAYS * 86_400_000;
  const recent = facts.filter((f) => Date.parse(f.workout.startedAt) >= since).slice(0, 30);
  const routines = await db.routines.bulkGet([...new Set([last, ...recent].flatMap((f) => f?.workout.routineId ?? []))]);
  const routineNames = new Map(routines.flatMap((r) => (r && !r.deletedAt ? [[r.id, r.name] as const] : [])));
  const placeOf = await placeFinder(db, userId);
  /** How friends see a workout: which one and when. */
  const shown = (f: WorkoutFacts) => ({
    id: f.workout.id,
    day: localDayKey(new Date(f.workout.startedAt)),
    label: (f.workout.session?.name ?? routineNames.get(f.workout.routineId ?? "") ?? f.activity?.label ?? muscleLabel(f)).slice(0, 80),
  });

  const where = (f: WorkoutFacts) => {
    const place = f.logged ? null : placeOf(f.workout);
    return place ? { place: { name: place.name.slice(0, 80), kind: place.kind } } : {};
  };

  const summary: ProfileSummary = {
    weekStart: localDayKey(monday),
    weeklyGoal: goal,
    thisWeek,
    streak: weekStreak(facts, now, goal),
    workoutsThisMonth: facts.filter((f) => new Date(f.workout.startedAt) >= monthStart).length,
    totalWorkouts: facts.length,
    lastWorkout: last ? shown(last) : null,
    recentWorkouts: recent.map((f) => ({
      ...shown(f),
      time: localTime(f.workout.startedAt),
      ...where(f),
      minutes: Math.round(f.durationMin),
      exercises: [...new Map(f.exerciseSets.map(({ exercise: e }) => [e.id, { exerciseId: e.id, name: e.name.slice(0, 80), sets: f.exerciseSets.reduce((n, b) => n + (b.exercise.id === e.id ? b.sets : 0), 0) }])).values()].slice(0, 40),
      ...(f.logged ? { activity: { slug: f.logged.activity.slug, distanceM: f.logged.set.distanceM, seconds: f.logged.set.durationSeconds } } : {}),
    })),
    weekMinutes: weeklyBuckets(facts, now, 12).map((b) => Math.round(b.durationMin)),
    trees: sharedTrees(facts, now),
    achievements: {
      unlocked: unlocked.length,
      total: achievements.length,
      recent: unlocked.filter(isNews).slice(0, 8).map((a) => ({ id: a.id, title: a.title, day: localDayKey(new Date(a.unlockedAt!)) })),
    },
  };

  // This week's totals for the owner's own Friday summary push (friends never get these).
  const weekFacts = facts.filter((f) => new Date(f.workout.startedAt) >= monday);
  summary.week = {
    volumeKg: Math.round(weekFacts.reduce((n, f) => n + f.volumeKg, 0)),
    minutes: Math.round(weekFacts.reduce((n, f) => n + f.durationMin, 0)),
    prs: weekFacts.reduce((n, f) => n + f.records.length, 0),
  };

  if (settings.shareRecords) {
    // Personal records on the lifts trained most often (heaviest set ever, and when).
    const count = new Map<string, number>();
    for (const f of facts) for (const id of Object.keys(f.bestKgByExercise)) count.set(id, (count.get(id) ?? 0) + 1);
    const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
    const records: NonNullable<ProfileSummary["records"]> = [];
    for (const id of top) {
      let best: { kg: number; reps: number; at: string; improved: boolean } | null = null;
      for (const f of [...facts].reverse()) {
        const kg = f.bestKgByExercise[id];
        const reps = f.bestRepsByExercise[id] ?? 1;
        // Heavier wins; at the same weight, more reps is the better record.
        if (kg != null && (!best || kg > best.kg || (kg === best.kg && reps > best.reps))) best = { kg, reps, at: f.workout.startedAt, improved: best !== null };
      }
      const ex = await db.exercises.get(id);
      if (best && ex) records.push({ exerciseId: id, name: ex.name.slice(0, 80), weightKg: best.kg, reps: Math.max(1, best.reps), day: localDayKey(new Date(best.at)), ...(best.improved ? { improved: true } : {}) });
    }
    summary.records = records;
  }
  return summary;
}

// One publish at a time, each reading settings fresh, so an older publish can't land last
// with stale settings (e.g. records still included right after turning them off).
let publishing: Promise<unknown> = Promise.resolve();

/** Publish the summary if it changed since last time. Cheap no-op otherwise. */
export function publishSummary(db: LiftlogDB, userId: string, fetchFn?: Fetch, now = new Date()): Promise<boolean> {
  const run = publishing.catch(() => undefined).then(() => publishNow(db, userId, fetchFn, now));
  publishing = run;
  return run;
}

async function publishNow(db: LiftlogDB, userId: string, fetchFn: Fetch | undefined, now: Date): Promise<boolean> {
  const settings = await readSettings(db);
  const summary = await buildSummary(db, userId, settings, now);
  const body = JSON.stringify(summary);
  if ((await db.meta.get(PUBLISHED))?.value === body) return false;
  await createApi(fetchFn).send("PUT", "/api/profile/summary", summary);
  await db.meta.put({ key: PUBLISHED, value: body });
  return true;
}

/** After each sync: settings first (the goal feeds the streak), then the summary. Errors are left for the next sync. */
export async function afterSync(db: LiftlogDB, userId: string, fetchFn?: Fetch) {
  try {
    await syncSettings(db, fetchFn);
    await publishSummary(db, userId, fetchFn);
  } catch {
    /* offline or API asleep: try again next time */
  }
}
