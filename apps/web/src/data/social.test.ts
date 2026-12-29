import "fake-indexeddb/auto";
import type { Exercise } from "@liftlog/shared";
import { NOWHERE, profileSummarySchema } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { setWorkoutPlace } from "./place-rows";
import { newPlace, savePlace } from "./places";
import { afterSync, buildSummary, publishSummary, readSettings, syncSettings, updateSettings } from "./social";
import { addExercises, addSet, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const U = "user-1";
const SQUAT = "00000000-0000-5000-8000-000000000001";
let db: LiftlogDB;
let t = Date.parse("2026-12-14T17:00:00Z"); // Monday
const clock = () => new Date((t += 1000));

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
  await db.exercises.put({ id: SQUAT, slug: "Barbell_Squat", name: "Barbell Squat", primaryMuscles: ["quadriceps"], secondaryMuscles: [], equipment: "barbell", trackingType: "weight_reps" } as unknown as Exercise);
});

async function logSquat(sets: [number, number][]) {
  const w = await startWorkout(db, U, clock);
  await addExercises(db, w, [SQUAT], clock);
  const [we] = await listWorkoutExercises(db, w.id);
  while ((await listSets(db, we!.id)).length < sets.length) await addSet(db, we!, clock);
  const rows = await listSets(db, we!.id);
  for (const [i, [kg, reps]] of sets.entries()) {
    await updateSet(db, rows[i]!.id, { weightKg: kg, reps }, clock);
    await toggleSetComplete(db, (await db.workoutSets.get(rows[i]!.id))!, undefined, clock);
  }
  await finishWorkout(db, w.id, clock);
}

/** Records requests; answers GET settings with `server`. */
function fakeApi(server = { weeklyGoal: 3, shareProfile: true, shareRecords: true }) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === "GET") return new Response(JSON.stringify(server), { status: 200 });
    return new Response(null, { status: method === "PUT" && url.endsWith("summary") ? 204 : 200 });
  };
  return { calls, fetchFn };
}

describe("sharing", () => {
  it("summarises what friends may see: streak, goal, badges, last workout, records", async () => {
    await logSquat([[100, 5], [110, 3]]);
    await logSquat([[110, 4]]);
    const s = profileSummarySchema.parse(await buildSummary(db, U, { weeklyGoal: 2, shareProfile: true, shareRecords: true }, new Date(t)));
    expect(s).toMatchObject({ weekStart: "2026-12-14", weeklyGoal: 2, thisWeek: 2, streak: 1, totalWorkouts: 2 });
    expect(s.lastWorkout).toMatchObject({ day: "2026-12-14", label: "Quadriceps" });
    expect(s.achievements.recent[0]).toMatchObject({ day: "2026-12-14" });
    expect(s.achievements.recent[0]).not.toHaveProperty("icon"); // friends look the art up by id
    expect(s.achievements.unlocked).toBeGreaterThan(0);
    expect(s.records).toEqual([{ exerciseId: SQUAT, name: "Barbell Squat", weightKg: 110, reps: 4, day: "2026-12-14", improved: true }]);
    // For the feed: what was trained and how long, how many sets and when, never weights or reps.
    expect(s.recentWorkouts).toHaveLength(2);
    expect(s.recentWorkouts![0]).toEqual({ id: s.lastWorkout!.id, day: "2026-12-14", time: "17:00", label: "Quadriceps", minutes: 0, exercises: [{ exerciseId: SQUAT, name: "Barbell Squat", sets: 1 }] });
    const later = await buildSummary(db, U, { weeklyGoal: 2, shareProfile: true, shareRecords: true }, new Date(t + 15 * 86_400_000));
    expect(later.recentWorkouts).toEqual([]);
    expect(later.lastWorkout).toEqual(s.lastWorkout);

    const noRecords = await buildSummary(db, U, { weeklyGoal: 2, shareProfile: true, shareRecords: false }, new Date(t));
    expect(noRecords.records).toBeUndefined();
  });

  it("says where a workout was, when that is known", async () => {
    const summary = async () => (await buildSummary(db, U, { weeklyGoal: 2, shareProfile: true, shareRecords: true }, new Date(t))).recentWorkouts!.map((w) => w.place);
    await logSquat([[100, 5]]);
    expect(await summary()).toEqual([undefined]);
    const gym = { ...(await newPlace("gym", "Nordic Gym")), barKg: 20 };
    const home = await newPlace("home", "Home");
    await savePlace(db, U, gym);
    await savePlace(db, U, home);
    const [first] = await db.workouts.toArray();
    await setWorkoutPlace(db, first!.id, home.id);
    expect(await summary()).toEqual([{ name: "Home", kind: "home" }]);
    // The next one is probably at the same place, until the user says otherwise.
    await logSquat([[100, 5]]);
    expect(await summary()).toEqual([{ name: "Home", kind: "home" }, { name: "Home", kind: "home" }]);
    const latest = (await db.workouts.toArray()).find((w) => w.id !== first!.id)!;
    await setWorkoutPlace(db, latest.id, NOWHERE);
    expect(await summary()).toEqual([undefined, { name: "Home", kind: "home" }]);
    await logSquat([[100, 5]]);
    expect((await summary())[0]).toBeUndefined();
  });

  it("a first time with an exercise is a record to show, but not news", async () => {
    await logSquat([[100, 5]]);
    const s = await buildSummary(db, U, { weeklyGoal: 2, shareProfile: true, shareRecords: true }, new Date(t));
    expect(s.records).toMatchObject([{ weightKg: 100 }]);
    expect(s.records![0]).not.toHaveProperty("improved");
  });

  it("adds this week's totals for the owner's Friday summary: volume, time and PRs", async () => {
    await logSquat([[100, 5], [110, 3]]);
    await logSquat([[120, 2]]); // heaviest: 1 PR
    await logSquat([[115, 5], [115, 6]]); // est. 1RM, twice: still 1 PR
    await logSquat([[100, 5]]);
    const s = await buildSummary(db, U, { weeklyGoal: 3, shareProfile: true, shareRecords: false }, new Date(t));
    expect(s.week).toEqual({ volumeKg: 500 + 330 + 240 + 575 + 690 + 500, minutes: 0, prs: 2 });
  });

  it("publishes only when something changed", async () => {
    await logSquat([[100, 5]]);
    const api = fakeApi();
    expect(await publishSummary(db, U, api.fetchFn, new Date(t))).toBe(true);
    expect(await publishSummary(db, U, api.fetchFn, new Date(t))).toBe(false);
    await logSquat([[100, 5]]);
    expect(await publishSummary(db, U, api.fetchFn, new Date(t))).toBe(true);
    expect(api.calls.filter((c) => c.url === "/api/profile/summary")).toHaveLength(2);
  });

  it("publishes run one at a time, so the last one sent uses the latest settings", async () => {
    await logSquat([[100, 5]]);
    const sent: { records?: unknown }[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const slow = async (_url: string, init?: RequestInit) => {
      if (first) {
        first = false;
        await gate; // the first publish is slow on the network
      }
      sent.push(JSON.parse(String(init!.body)));
      return new Response(null, { status: 204 });
    };
    const a = publishSummary(db, U, slow, new Date(t));
    await db.meta.put({ key: "settings.shareRecords", value: "false" });
    const b = publishSummary(db, U, slow, new Date(t));
    release();
    await Promise.all([a, b]);
    expect("records" in sent.at(-1)!).toBe(false);
  });

  it("first sync uploads a goal set on this device; later the account wins", async () => {
    await db.meta.put({ key: "settings.weeklyGoal", value: "4" });
    const api = fakeApi({ weeklyGoal: 2, shareProfile: true, shareRecords: true });
    await syncSettings(db, api.fetchFn);
    expect(api.calls[0]).toMatchObject({ method: "PUT", url: "/api/profile/settings", body: { weeklyGoal: 4 } });
    await syncSettings(db, api.fetchFn);
    expect((await readSettings(db)).weeklyGoal).toBe(2);
  });

  it("a server answer that arrives after a local change doesn't undo it", async () => {
    await db.meta.put({ key: "social.settingsSynced", value: "1" });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "GET") {
        await gate;
        return new Response(JSON.stringify({ weeklyGoal: 3, shareProfile: true, shareRecords: true }));
      }
      return new Response("{}");
    };
    const pending = syncSettings(db, slow);
    await updateSettings(db, { shareRecords: false }, slow);
    release();
    await pending;
    expect((await readSettings(db)).shareRecords).toBe(false);
  });

  it("a change made while a save is in flight stays marked unsaved", async () => {
    let first = true;
    const fetchFn = async () => {
      if (first) {
        first = false;
        // Second change lands while the first save is on the wire, and can't reach the server.
        await updateSettings(db, { shareProfile: false }, async () => {
          throw new TypeError("offline");
        });
      }
      return new Response("{}");
    };
    await updateSettings(db, { shareRecords: false }, fetchFn);
    const api = fakeApi();
    await afterSync(db, U, api.fetchFn);
    expect(api.calls[0]).toMatchObject({ method: "PUT", body: { shareProfile: false, shareRecords: false } });
  });

  it("a change made offline is kept and sent on the next sync", async () => {
    const offline = async () => {
      throw new TypeError("offline");
    };
    await updateSettings(db, { shareRecords: false }, offline);
    expect((await readSettings(db)).shareRecords).toBe(false);
    const api = fakeApi();
    await afterSync(db, U, api.fetchFn);
    expect(api.calls[0]).toMatchObject({ method: "PUT", body: { shareRecords: false } });
    expect(api.calls.some((c) => c.method === "GET")).toBe(false);
  });
});
