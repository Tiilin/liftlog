import "fake-indexeddb/auto";
import type { GarminActivity, GarminResponse } from "@liftlog/shared";
import { workoutSchema, workoutSetSchema } from "@liftlog/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../test-fixtures";
import { saveActivity, startActivity, workoutActivity } from "./activities";
import { LiftlogDB } from "./db";
import { addFound, createGarmin, findNew } from "./garmin";
import { discardWorkout, getActiveWorkout } from "./workouts";

const U = "u1";
const T = Date.parse("2026-12-26T09:00:00Z");
const MIN = 60_000;
const run = makeExercise({ slug: "Running_Outdoor", name: "Running, Outdoor", category: "cardio", trackingType: "distance_duration" });
const fromWatch = (id: string, over: Partial<GarminActivity> = {}): GarminActivity => ({ id, slug: "Running_Outdoor", startedAt: new Date(T).toISOString(), durationSeconds: 2710, distanceM: 8240, avgHeartRate: 151, climbM: 84, ...over });
const later = (minutes: number) => new Date(T + minutes * MIN).toISOString();

const freshDb = async () => {
  const d = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await d.open();
  await d.exercises.add(run);
  return d;
};
let db: LiftlogDB;
beforeEach(async () => void (db = await freshDb()));

const add = async (d: LiftlogDB, ...activities: GarminActivity[]) => addFound(d, U, await findNew(d, U, activities));
async function logByHand(startedAt: number, seconds: number, km = 8) {
  await startActivity(db, U, run.id, startedAt);
  const workout = (await getActiveWorkout(db, U))!;
  await saveActivity(db, workout, (await workoutActivity(db, workout.id))!, { distanceM: km * 1000, durationSeconds: seconds, notes: "Felt good" }, startedAt + seconds * 1000);
  return workout.id;
}

describe("adding what the watch has", () => {
  it("makes a normal activity, with heart rate and climb", async () => {
    const [news] = await add(db, fromWatch("1"));
    const workout = (await db.workouts.get(news!.workoutId))!;
    expect(workout).toMatchObject({ garminActivityId: "1", avgHeartRate: 151, climbM: 84, startedAt: later(0), finishedAt: "2026-12-26T09:45:10.000Z", _dirty: 1 });
    const logged = (await workoutActivity(db, workout.id))!;
    expect(logged).toMatchObject({ activity: { label: "Run" }, set: { distanceM: 8240, durationSeconds: 2710 } });
    // The ids are made here, so check that a push accepts them.
    workoutSchema.parse(workout);
    workoutSetSchema.parse(logged.set);
  });

  it("adds each one once, also after it was deleted, and with the same ids on another phone", async () => {
    const [news] = await add(db, fromWatch("1"));
    const found = await findNew(db, U, [fromWatch("1"), fromWatch("2", { startedAt: later(600) })]);
    expect(found.map((f) => f.from.id)).toEqual(["2"]);
    await discardWorkout(db, news!.workoutId);
    expect(await findNew(db, U, [fromWatch("1")])).toEqual([]);
    const [other] = await add(await freshDb(), fromWatch("1"));
    expect(other!.workoutId).toBe(news!.workoutId);
  });

  it("two checks at once add one workout", async () => {
    const found = await findNew(db, U, [fromWatch("1")]);
    const added = await Promise.all([addFound(db, U, found), addFound(db, U, found)]);
    expect([added.flat().length, await db.workouts.count(), await db.workoutSets.count()]).toEqual([1, 1, 1]);
  });

  it("gives an activity logged by hand the watch's numbers, once, and keeps its note", async () => {
    const id = await logByHand(T + 2 * MIN, 43 * 60);
    const activities = [fromWatch("1"), fromWatch("2", { startedAt: later(44), durationSeconds: 600 })];
    const found = await findNew(db, U, activities);
    expect(found.map((f) => f.same?.workout.id ?? null)).toEqual([id, null]);
    await addFound(db, U, found);
    expect(await db.workouts.get(id)).toMatchObject({ garminActivityId: "1", notes: "Felt good", startedAt: later(0), avgHeartRate: 151 });
    expect((await workoutActivity(db, id))!.set).toMatchObject({ distanceM: 8240, durationSeconds: 2710 });
    expect(await db.workouts.count()).toBe(2);
  });

  it("waits while Crosscut's own clock may be timing the same activity", async () => {
    await startActivity(db, U, run.id, T + MIN);
    expect(await findNew(db, U, [fromWatch("1")])).toEqual([]);
    expect(await findNew(db, U, [fromWatch("0", { startedAt: later(-60) })])).toHaveLength(1);
  });
});

describe("checking with the server", () => {
  const answer = (over: Partial<GarminResponse> = {}): GarminResponse => ({ status: "on", auto: true, started: true, activities: [fromWatch("1")], ...over });
  let server: GarminResponse;
  const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(server));
  const garmin = createGarmin(fetchFn);
  beforeEach(() => { fetchFn.mockClear(); server = answer(); });

  it("adds by itself, and asks the server at most every five minutes", async () => {
    await garmin.check(db, U);
    await garmin.check(db, U);
    expect([await db.workouts.count(), fetchFn.mock.calls.length]).toEqual([1, 1]);
    await garmin.check(db, U, true);
    expect([await db.workouts.count(), fetchFn.mock.calls.length]).toEqual([1, 2]);
  });

  it.each([["the first choice is made", { started: false }], ["automatic is off", { auto: false }]])("adds nothing by itself while %s", async (_, over) => {
    server = answer(over);
    await garmin.check(db, U);
    expect(await db.workouts.count()).toBe(0);
  });

  it("asks nothing when the sync before it failed, since activities could be missing here", async () => {
    await db.meta.put({ key: "sync.lastError", value: "HTTP 500" });
    await garmin.check(db, U);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("sends what was turned down and adds the rest", async () => {
    server = answer({ started: false, activities: [fromWatch("1"), fromWatch("2", { startedAt: later(600) })] });
    await garmin.check(db, U);
    const found = await findNew(db, U, server.activities);
    await garmin.answer(db, U, found, found.slice(0, 1));
    expect(fetchFn.mock.calls.at(-1)).toMatchObject(["/api/garmin/answer", { body: JSON.stringify({ skipped: ["2"] }) }]);
    expect((await db.workouts.toArray()).map((w) => w.garminActivityId)).toEqual(["1"]);
  });
});
