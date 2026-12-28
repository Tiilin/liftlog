import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../test-fixtures";
import { LiftlogDB } from "./db";
import { EXERCISE_CHECK_INTERVAL_MS, syncExercises } from "./sync-exercises";

const respond = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

describe("syncExercises", () => {
  it("does a full pull first, then incremental pulls with since", async () => {
    const squat = makeExercise({ name: "Squat" });
    const custom = makeExercise({ name: "My Row", isCustom: true, ownerId: "u1" });
    const deleted = { deletedAt: "2026-12-18T10:00:00.000Z", updatedAt: "2026-12-18T10:00:00.000Z" };
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(respond({ exercises: [squat, custom], version: "2026-12-17T20:56:00.000Z" }))
      .mockResolvedValueOnce(
        respond({
          exercises: [{ ...custom, ...deleted }, { ...squat, ...deleted }],
          version: "2026-12-18T10:00:00.000Z",
        }),
      );

    let now = 1_000;
    expect(await syncExercises(db, fetchFn, () => now)).toEqual({ skipped: false, updated: 2 });
    expect(fetchFn).toHaveBeenLastCalledWith("/api/exercises", expect.anything());
    expect(await db.exercises.count()).toBe(2);

    // Within the check interval: no network call.
    expect((await syncExercises(db, fetchFn, () => now)).skipped).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    now += EXERCISE_CHECK_INTERVAL_MS + 1;
    expect(await syncExercises(db, fetchFn, () => now)).toEqual({ skipped: false, updated: 2 });
    expect(fetchFn).toHaveBeenLastCalledWith(
      `/api/exercises?since=${encodeURIComponent("2026-12-17T20:56:00.000Z")}`,
      expect.anything(),
    );
    // Kept for its name in past workouts, but marked as deleted.
    for (const e of [custom, squat]) expect((await db.exercises.get(e.id))?.deletedAt).toBe("2026-12-18T10:00:00.000Z");
  });

  it("checks again at once after an app update, even within the check interval", async () => {
    const squat = makeExercise({ name: "Squat" });
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(respond({ exercises: [squat], version: "2026-12-17T20:56:00.000Z" }))
      .mockResolvedValueOnce(
        respond({ exercises: [{ ...squat, pregnancyFriendly: true, updatedAt: "2026-12-18T19:00:00.000Z" }], version: "2026-12-18T19:00:00.000Z" }),
      );
    const now = () => 1_000;

    await syncExercises(db, fetchFn, now, false, "build-1");
    // Same build, same day: skipped.
    expect((await syncExercises(db, fetchFn, now, false, "build-1")).skipped).toBe(true);
    // New build (deployed after a data migration): incremental pull right away.
    expect(await syncExercises(db, fetchFn, now, false, "build-2")).toEqual({ skipped: false, updated: 1 });
    expect(fetchFn).toHaveBeenLastCalledWith(`/api/exercises?since=${encodeURIComponent("2026-12-17T20:56:00.000Z")}`, expect.anything());
    expect((await db.exercises.get(squat.id))?.pregnancyFriendly).toBe(true);
    expect((await syncExercises(db, fetchFn, now, false, "build-2")).skipped).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("throws on HTTP errors and keeps local data", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response("nope", { status: 502 }));
    await expect(syncExercises(db, fetchFn)).rejects.toThrow("502");
    expect(await db.exercises.count()).toBe(0);
  });
});
