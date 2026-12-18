import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { finishSetTimer, getSetTimer, startSetTimer, timerDisplay } from "./set-timer";

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

describe("set timer", () => {
  it("counts down to a target and records the target when it runs out", async () => {
    await startSetTimer(db, "s1", 45, 1_000);
    const t = (await getSetTimer(db))!;
    expect(timerDisplay(t, 11_000)).toEqual({ seconds: 35, done: false });
    expect(timerDisplay(t, 50_000)).toEqual({ seconds: 0, done: true });
    expect(await finishSetTimer(db, "s1", 90_000)).toBe(45); // came back late: still the target
    expect(await finishSetTimer(db, "s1", 90_000)).toBeNull(); // only once
  });

  it("works as a stopwatch without a target, and stopping early records the time so far", async () => {
    await startSetTimer(db, "s2", null, 0);
    expect(timerDisplay((await getSetTimer(db))!, 75_400)).toEqual({ seconds: 75, done: false });
    expect(await finishSetTimer(db, "s2", 75_400)).toBe(75);
    await startSetTimer(db, "s3", 60, 0);
    expect(await finishSetTimer(db, "s3", 20_000)).toBe(20);
  });

  it("starting another set's timer replaces the running one", async () => {
    await startSetTimer(db, "a", 30, 0);
    await startSetTimer(db, "b", 30, 0);
    expect(await finishSetTimer(db, "a", 5_000)).toBeNull();
    expect(await finishSetTimer(db, "b", 5_000)).toBe(5);
  });
});
