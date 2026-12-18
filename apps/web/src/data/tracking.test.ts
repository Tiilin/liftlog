import "fake-indexeddb/auto";
import type { Exercise } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { previousForWorkout, saveRoutine, startRoutineWorkout } from "./routines";
import { defaultTarget, effectiveTracking, formatTarget, setTracking, trackingOverrides } from "./tracking";

const U = "user-1";
const PLANK = "00000000-0000-5000-8000-000000000004";
let db: LiftlogDB;

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

describe("tracking", () => {
  it("formats targets the way each exercise is logged", () => {
    expect(formatTarget(defaultTarget("weight_reps"), "weight_reps")).toBe("3 × 8");
    expect(formatTarget({ sets: 3, reps: 5, weightKg: 100 }, "weight_reps")).toBe("3 × 5 · 100 kg");
    expect(formatTarget(defaultTarget("reps_only"), "reps_only")).toBe("3 × 10");
    expect(formatTarget(defaultTarget("duration"), "duration")).toBe("3 × 45 s");
    expect(formatTarget({ sets: 2, durationSeconds: 90 }, "duration")).toBe("2 × 1:30 min");
    expect(formatTarget(defaultTarget("distance_duration"), "distance_duration")).toBe("20 min");
    expect(formatTarget({ sets: 1, durationSeconds: 1800, distanceM: 8000 }, "distance_duration")).toBe("30 min · 8 km");
    expect(formatTarget({ sets: 3, reps: null, weightKg: null }, "duration")).toBe("3 × ?");
  });

  it("a personal choice overrides the library, can be reset, and the newest of duplicates wins", async () => {
    const ex = { id: PLANK, trackingType: "duration" } as Exercise;
    expect(effectiveTracking(ex, await trackingOverrides(db, U))).toBe("duration");
    await setTracking(db, U, PLANK, "weight_reps", new Date("2026-12-18T10:00:00Z"));
    expect(effectiveTracking(ex, await trackingOverrides(db, U))).toBe("weight_reps");

    // Another device created its own row later (arrives by sync).
    await db.exercisePrefs.put({ id: crypto.randomUUID(), userId: U, exerciseId: PLANK, trackingType: "reps_only", createdAt: "2026-12-18T11:00:00.000Z", updatedAt: "2026-12-18T11:00:00.000Z", deletedAt: null });
    expect(effectiveTracking(ex, await trackingOverrides(db, U))).toBe("reps_only");

    await setTracking(db, U, PLANK, null, new Date("2026-12-18T12:00:00Z"));
    expect(effectiveTracking(ex, await trackingOverrides(db, U))).toBe("duration");
    expect((await db.exercisePrefs.toArray()).filter((r) => !r.deletedAt)).toHaveLength(1);
  });

  it("routine time targets become the sets' 'previous' values, so the timer knows how long", async () => {
    const id = await saveRoutine(db, U, {
      name: "Core",
      notes: "",
      variantsEnabled: false,
      alternation: "weekly",
      heavyWeekParity: "even",
      exercises: [{ exerciseId: PLANK, notes: "", supersetGroup: null, heavy: { sets: 3, reps: null, weightKg: null, durationSeconds: 45 }, light: defaultTarget("duration") }],
    });
    const w = await startRoutineWorkout(db, U, id, "heavy");
    const prev = await previousForWorkout(db, w, PLANK);
    expect(prev.map((s) => s.durationSeconds)).toEqual([45, 45, 45]);
    expect(await db.workoutSets.count()).toBe(3);
  });
});
