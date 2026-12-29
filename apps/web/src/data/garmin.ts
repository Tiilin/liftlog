import { garminActivitySchema, garminResponseSchema, newSetRow, newWorkoutExerciseRow, newWorkoutRow, type Exercise, type GarminActivity, type GarminResponse, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { z } from "zod";
import { ACTIVITIES, activityExercises, workoutActivity, type Activity, type LoggedActivity } from "./activities";
import { createApi, type Fetch } from "./api";
import { db as appDb, type LiftlogDB } from "./db";
import { json, localSetting } from "./local-setting";
import { getSyncStatus, requestSync } from "./sync";

/**
 * Runs, rides, walks and swims from a Garmin watch (issue #192). The server talks to Garmin and says what
 * is new; here they become normal activities, written to Dexie and synced like anything else.
 */

/** The server's latest answer, with whose it is and when it came. */
const stateSchema = garminResponseSchema.extend({ userId: z.string(), checkedAt: z.number() });
type GarminState = z.infer<typeof stateSchema>;
const state = localSetting<GarminState, null>("garmin.state", null, json(stateSchema));

export function useGarmin(userId: string): GarminState | null {
  const s = state.use();
  return s?.userId === userId ? s : null;
}

/** The latest activities added by themselves, shown on the Workout page until closed. */
const newsSchema = z.array(garminActivitySchema.pick({ slug: true, distanceM: true, durationSeconds: true }).extend({ workoutId: z.string() }));
export type GarminNews = z.infer<typeof newsSchema>;
const news = localSetting("garmin.news", [], json(newsSchema));
const MAX_NEWS = 10;
export const clearGarminNews = () => news.clear();

/** Without those deleted since. */
export function useGarminNews(userId: string): GarminNews {
  return useLiveQuery(async () => {
    const items = await news.get();
    const rows = await appDb.workouts.bulkGet(items.map((n) => n.workoutId));
    return items.filter((_, i) => rows[i]?.userId === userId && !rows[i].deletedAt);
  }, [userId], []);
}

export interface Found {
  from: GarminActivity;
  activity: Activity;
  exercise: Exercise;
  /** The same outing, already logged with Crosscut's own clock. */
  same: { workout: Workout; logged: LoggedActivity } | null;
}

/** New activities waiting for the user's answer. */
export const useGarminWaiting = (userId: string): Found[] =>
  useLiveQuery(async () => {
    const s = await state.get();
    return s?.userId === userId && !addsByItself(s) ? findNew(appDb, userId, s.activities) : [];
  }, [userId], []);

const addsByItself = (s: GarminResponse) => s.status === "on" && s.auto && s.started;

const end = (a: GarminActivity) => Date.parse(a.startedAt) + a.durationSeconds * 1000;

/** The two were going on together for at least half of the shorter one. */
function sameTime(from: GarminActivity, workout: Workout): boolean {
  const [a, b] = [Date.parse(from.startedAt), Date.parse(workout.startedAt)];
  const [aEnd, bEnd] = [end(from), Date.parse(workout.finishedAt!)];
  const together = Math.min(aEnd, bEnd) - Math.max(a, b);
  return together > 0 && together >= Math.min(aEnd - a, bEnd - b) / 2;
}

/** What the watch has that isn't in Crosscut yet. */
export async function findNew(db: LiftlogDB, userId: string, activities: readonly GarminActivity[]): Promise<Found[]> {
  if (!activities.length) return [];
  const exercises = await activityExercises(db);
  const workouts = await db.workouts.where("userId").equals(userId).toArray();
  // Deleted ones count: an activity the user removed doesn't come back.
  const have = new Set(workouts.map((w) => w.garminActivityId));
  const alive = workouts.filter((w) => !w.deletedAt);
  const byHand = alive.filter((w) => w.finishedAt && !w.garminActivityId);
  const found: Found[] = [];
  for (const from of activities) {
    const match = exercises.find((e) => e.activity.slug === from.slug);
    if (!match || have.has(from.id)) continue;
    // The clock in Crosscut may be timing this very activity: wait until it is stopped.
    if (alive.some((w) => !w.finishedAt && Date.parse(w.startedAt) < end(from))) continue;
    let same: Found["same"] = null;
    for (const workout of byHand) {
      if (!sameTime(from, workout) || found.some((f) => f.same?.workout.id === workout.id)) continue;
      const logged = await workoutActivity(db, workout.id);
      if (logged) same = { workout, logged };
    }
    found.push({ from, ...match, same });
  }
  return found;
}

/** The same id for the same activity on every device, so two phones adding it make one workout. */
async function stableId(name: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`liftlog garmin ${name}`)));
  hash[6] = (hash[6]! & 0x0f) | 0x80; // version 8, custom
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Adds them as normal activities. One that was also logged by hand gets the watch's numbers instead of a double. */
export async function addFound(db: LiftlogDB, userId: string, found: readonly Found[]): Promise<GarminNews> {
  const now = new Date().toISOString();
  const withIds = await Promise.all(found.map(async (f) => ({ ...f, ids: await Promise.all(["workout", "exercise", "set"].map((part) => stableId(`${userId} ${f.from.id} ${part}`))) })));
  const added: GarminNews = [];
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.exercises], async () => {
    const have = new Set((await db.workouts.where("userId").equals(userId).toArray()).map((w) => w.garminActivityId));
    for (const { from, exercise, same, ids } of withIds) {
      if (have.has(from.id)) continue;
      const finishedAt = new Date(end(from)).toISOString();
      const result = { distanceM: from.distanceM, durationSeconds: from.durationSeconds, completedAt: finishedAt };
      const watch = { startedAt: from.startedAt, finishedAt, garminActivityId: from.id, avgHeartRate: from.avgHeartRate, climbM: from.climbM };
      let workoutId = same?.workout.id;
      if (same) {
        await db.workoutSets.update(same.logged.set.id, { ...result, updatedAt: now });
        await db.workouts.update(same.workout.id, { ...watch, updatedAt: now });
      } else {
        const next = [...ids];
        const ctx = { userId, now, newId: () => next.shift()! };
        const workout = { ...newWorkoutRow(ctx, { startedAt: from.startedAt }), ...watch };
        const we = newWorkoutExerciseRow(ctx, { workoutId: workout.id, exerciseId: exercise.id, position: 0 });
        if (!(await db.exercises.get(exercise.id))) await db.exercises.add(exercise);
        await db.workoutExercises.put(we);
        await db.workoutSets.put(newSetRow(ctx, we.id, 0, result));
        await db.workouts.put(workout);
        workoutId = workout.id;
      }
      added.push({ workoutId: workoutId!, slug: from.slug, distanceM: from.distanceM, durationSeconds: from.durationSeconds });
    }
  });
  if (added.length) requestSync();
  return added;
}

const MINUTE = 60_000;
/** Opening the app asks at most this often; someone without Garmin, once a day. */
const CHECK_EVERY = 30 * MINUTE;
const CHECK_UNCONNECTED_EVERY = 24 * 60 * MINUTE;

export function createGarmin(fetchFn?: Fetch) {
  const api = createApi(fetchFn);

  /** Keeps the answer, and adds what is new unless the user is to be asked. */
  async function take(db: LiftlogDB, userId: string, answer: GarminResponse) {
    await state.set({ ...answer, userId, checkedAt: Date.now() }, db);
    if (addsByItself(answer)) await addNew(db, userId, answer);
  }
  async function addNew(db: LiftlogDB, userId: string, answer: GarminResponse) {
    const added = await addFound(db, userId, await findNew(db, userId, answer.activities));
    if (added.length) await news.set([...added, ...(await news.get(db))].slice(0, MAX_NEWS), db);
  }
  const patch = async (db: LiftlogDB, change: Partial<GarminState>) => {
    const s = await state.get(db);
    if (s) await state.set({ ...s, ...change }, db);
  };

  return {
    /** Runs after a sync, so what other devices have added is known. Throws when Garmin or the API can't be reached. */
    async check(db: LiftlogDB, userId: string, force = false): Promise<void> {
      const s = await state.get(db);
      const last = s?.userId === userId ? s : null;
      const every = last?.status === "on" || last?.status === "expired" ? CHECK_EVERY : CHECK_UNCONNECTED_EVERY;
      if (!force && last && Date.now() - last.checkedAt < every) return;
      if ((await getSyncStatus(db)).lastError) return;
      await take(db, userId, await api.get("/api/garmin", garminResponseSchema));
    },
    async connect(db: LiftlogDB, userId: string, key: string): Promise<void> {
      await take(db, userId, await api.send("PUT", "/api/garmin", { key }, garminResponseSchema));
    },
    async disconnect(db: LiftlogDB): Promise<void> {
      await api.send("DELETE", "/api/garmin");
      await patch(db, { status: "off", started: false, auto: true, activities: [] });
    },
    /** Shown at once, and put back if it couldn't be saved. */
    async setAuto(db: LiftlogDB, userId: string, auto: boolean): Promise<void> {
      await patch(db, { auto });
      try {
        await api.send("PUT", "/api/garmin/auto", { auto });
      } catch (e) {
        await patch(db, { auto: !auto });
        throw e;
      }
      const s = await state.get(db);
      if (s?.userId === userId && addsByItself(s)) await addNew(db, userId, s);
    },
    /** The user has chosen which of the new ones to add; the others aren't offered again. */
    async answer(db: LiftlogDB, userId: string, found: readonly Found[], chosen: readonly Found[]): Promise<void> {
      const skipped = found.filter((f) => !chosen.includes(f)).map((f) => f.from.id);
      await api.send("POST", "/api/garmin/answer", { skipped });
      await addFound(db, userId, chosen);
      const s = await state.get(db);
      if (s) await patch(db, { started: true, activities: s.activities.filter((a) => !skipped.includes(a.id)) });
    },
  };
}
export const garmin = createGarmin();

export const activityBySlug = (slug: string) => ACTIVITIES.find((a) => a.slug === slug)!;
