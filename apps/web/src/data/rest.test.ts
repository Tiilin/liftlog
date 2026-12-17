import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import {
  adjustTimer,
  clearTimer,
  DEFAULT_REST_SECONDS,
  getRestSeconds,
  getTimer,
  remainingMs,
  setDefaultRest,
  setRestSeconds,
  startRest,
} from "./rest";

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

describe("rest timer", () => {
  it("uses the default, then a per-exercise override", async () => {
    expect(await getRestSeconds(db, "squat")).toBe(DEFAULT_REST_SECONDS);
    await setDefaultRest(db, 90);
    expect(await getRestSeconds(db, "squat")).toBe(90);
    await setRestSeconds(db, "squat", 180);
    expect(await getRestSeconds(db, "squat")).toBe(180);
    expect(await getRestSeconds(db, "bench")).toBe(90);
  });

  it("counts down from a stored end time and survives a new DB handle", async () => {
    await setRestSeconds(db, "squat", 90);
    await startRest(db, "w1", "squat", () => 1_000);
    const reopened = new LiftlogDB(db.name);
    const t = await getTimer(reopened);
    expect(t?.endsAt).toBe(91_000);
    expect(remainingMs(t!, 31_000)).toBe(60_000);
    expect(remainingMs(t!, 200_000)).toBe(0);
  });

  it("adjusts by ±seconds but never into the past", async () => {
    await setRestSeconds(db, "squat", 60);
    await startRest(db, "w1", "squat", () => 0);
    await adjustTimer(db, 15, () => 10_000);
    expect((await getTimer(db))?.endsAt).toBe(75_000);
    await adjustTimer(db, -120, () => 10_000);
    expect((await getTimer(db))?.endsAt).toBe(10_000);
  });

  it("does nothing when rest is off, and clears", async () => {
    await setRestSeconds(db, "plank", 0);
    expect(await startRest(db, "w1", "plank")).toBeNull();
    expect(await getTimer(db)).toBeNull();
    await startRest(db, "w1", "squat");
    await clearTimer(db);
    expect(await getTimer(db)).toBeNull();
  });
});
