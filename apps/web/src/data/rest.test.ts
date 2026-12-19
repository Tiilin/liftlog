import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import {
  adjustTimer,
  clearTimer,
  DEFAULT_REST_SECONDS,
  getRestSeconds,
  getTimer,
  getWorkoutRest,
  remainingMs,
  shouldWarn,
  setDefaultRest,
  setRestSeconds,
  setWorkoutRest,
  startRest,
} from "./rest";

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

const squat = { id: "we-squat", workoutId: "w1", exerciseId: "squat" };

describe("rest timer", () => {
  it("uses the default, then a per-exercise override", async () => {
    expect(await getRestSeconds(db, "squat")).toBe(DEFAULT_REST_SECONDS);
    await setDefaultRest(db, 90);
    expect(await getRestSeconds(db, "squat")).toBe(90);
    await setRestSeconds(db, "squat", 180);
    expect(await getRestSeconds(db, "squat")).toBe(180);
    expect(await getRestSeconds(db, "bench")).toBe(90);
  });

  it("in a workout: chosen now > routine > the exercise's own > default", async () => {
    const now = new Date().toISOString();
    const sync = { userId: "u1", createdAt: now, updatedAt: now, deletedAt: null };
    await db.workouts.put({ id: "w1", routineId: "r1", variant: null, startedAt: now, finishedAt: null, notes: null, ...sync });
    await db.routineExercises.put({ id: "re1", routineId: "r1", exerciseId: "squat", position: 0, restSeconds: 150, notes: null, supersetGroup: null, variant: null, ...sync });
    await setDefaultRest(db, 90);
    await setRestSeconds(db, "squat", 60);
    expect(await getWorkoutRest(db, squat)).toBe(150);
    // Not in the routine: the exercise's own rest.
    await setRestSeconds(db, "bench", 45);
    expect(await getWorkoutRest(db, { id: "we-bench", workoutId: "w1", exerciseId: "bench" })).toBe(45);
    // Chosen during the workout wins, and is remembered for the exercise.
    await setWorkoutRest(db, squat, 0);
    expect(await getWorkoutRest(db, squat)).toBe(0);
    expect(await getRestSeconds(db, "squat")).toBe(0);
    expect(await startRest(db, squat)).toBeNull();
    // A workout without a routine uses the exercise's own.
    await db.workouts.put({ id: "w2", routineId: null, variant: null, startedAt: now, finishedAt: null, notes: null, ...sync });
    await setRestSeconds(db, "squat", 120);
    expect(await getWorkoutRest(db, { id: "we2", workoutId: "w2", exerciseId: "squat" })).toBe(120);
  });

  it("counts down from a stored end time and survives a new DB handle", async () => {
    await setRestSeconds(db, "squat", 90);
    await startRest(db, squat, () => 1_000);
    const reopened = new LiftlogDB(db.name);
    const t = await getTimer(reopened);
    expect(t?.endsAt).toBe(91_000);
    expect(remainingMs(t!, 31_000)).toBe(60_000);
    expect(remainingMs(t!, 200_000)).toBe(0);
  });

  it("adjusts by ±seconds but never into the past", async () => {
    await setRestSeconds(db, "squat", 60);
    await startRest(db, squat, () => 0);
    await adjustTimer(db, 15, () => 10_000);
    expect((await getTimer(db))?.endsAt).toBe(75_000);
    await adjustTimer(db, -120, () => 10_000);
    expect((await getTimer(db))?.endsAt).toBe(10_000);
  });

  it("does nothing when rest is off, and clears", async () => {
    await setRestSeconds(db, "plank", 0);
    expect(await startRest(db, { id: "we-plank", workoutId: "w1", exerciseId: "plank" })).toBeNull();
    expect(await getTimer(db)).toBeNull();
    await startRest(db, squat);
    await clearTimer(db);
    expect(await getTimer(db)).toBeNull();
  });
});

describe("10-second warning", () => {
  const timer = (startedAt: number, endsAt: number) => ({ workoutId: "w", exerciseId: "e", startedAt, endsAt });

  it("fires once the remaining time crosses 10 s", () => {
    const t = timer(0, 60_000);
    expect(shouldWarn(t, 49_000, null)).toBe(false);
    expect(shouldWarn(t, 50_000, null)).toBe(true);
    expect(shouldWarn(t, 55_000, null)).toBe(true);
  });

  it("fires only once per timer", () => {
    const t = timer(0, 60_000);
    expect(shouldWarn(t, 51_000, 0)).toBe(false);
    // A new timer (new start) warns again.
    expect(shouldWarn(timer(100_000, 160_000), 151_000, 0)).toBe(true);
  });

  it("does not fire once rest is over", () => {
    expect(shouldWarn(timer(0, 60_000), 60_000, null)).toBe(false);
    expect(shouldWarn(timer(0, 60_000), 3_600_000, null)).toBe(false);
  });

  it("follows +/- adjustments of the end time", () => {
    // 60 s timer, +15 s: the warning moves to 65 s.
    expect(shouldWarn(timer(0, 75_000), 60_000, null)).toBe(false);
    expect(shouldWarn(timer(0, 75_000), 65_000, null)).toBe(true);
    // -15 s with 20 s left jumps past the mark: warn right away.
    expect(shouldWarn(timer(0, 45_000), 40_000, null)).toBe(true);
  });

  it("is skipped for rest of 15 s or less", () => {
    expect(shouldWarn(timer(0, 15_000), 6_000, null)).toBe(false);
    expect(shouldWarn(timer(0, 30_000), 22_000, null)).toBe(true);
    // A 30 s timer shortened by 15 s is 15 s in total.
    expect(shouldWarn(timer(0, 15_000), 10_000, null)).toBe(false);
  });
});
