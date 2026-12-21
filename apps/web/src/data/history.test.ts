import "fake-indexeddb/auto";
import type { WorkoutSet } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { exerciseHistory, groupByMonth, loadFinishedHistory, workoutDetail } from "./history";
import { metricsFor } from "@liftlog/shared";
import { addExercises, addSet, discardWorkout, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const U = "u1";
const SQUAT = "00000000-0000-5000-8000-000000000001";
let db: LiftlogDB;
let t = Date.parse("2026-11-01T10:00:00Z");
const clock = () => new Date((t += 60_000));

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

async function log(sets: [number, number, WorkoutSet["setType"]?][], variant: "heavy" | "light" | null = null) {
  const w = await startWorkout(db, U, clock);
  if (variant) await db.workouts.update(w.id, { variant });
  await addExercises(db, w, [SQUAT], clock);
  const [we] = await listWorkoutExercises(db, w.id);
  while ((await listSets(db, we!.id)).length < sets.length) await addSet(db, we!, clock);
  const rows = await listSets(db, we!.id);
  for (const [i, [kg, reps, type]] of sets.entries()) {
    await updateSet(db, rows[i]!.id, { weightKg: kg, reps, setType: type ?? "normal" }, clock);
    await toggleSetComplete(db, rows[i]!, undefined, clock);
  }
  await finishWorkout(db, w.id, clock);
  t += 7 * 24 * 3600_000;
  return w;
}

const set = (p: Partial<WorkoutSet>): WorkoutSet => ({
  id: crypto.randomUUID(), userId: U, workoutExerciseId: "x", position: 0, setType: "normal",
  weightKg: null, reps: null, durationSeconds: null, distanceM: null, rpe: null,
  completedAt: "2026-01-01T00:00:00Z", createdAt: "", updatedAt: "", deletedAt: null, ...p,
});

describe("metrics", () => {
  const [e1rm, heaviest, bestSet, volume, reps] = metricsFor("weight_reps");
  const sets = [
    set({ setType: "warmup", weightKg: 140, reps: 1 }),
    set({ weightKg: 100, reps: 5 }),
    set({ weightKg: 90, reps: 8 }),
  ];
  it("ignores warm-ups and computes each metric", () => {
    expect(e1rm!.compute(sets)).toBeCloseTo(116.67, 1);
    expect(heaviest!.compute(sets)).toBe(100);
    expect(bestSet!.compute(sets)).toBe(720);
    expect(volume!.compute(sets)).toBe(1220);
    expect(reps!.compute(sets)).toBe(13);
  });
  it("returns null without data and offers type-specific metrics", () => {
    expect(e1rm!.compute([])).toBeNull();
    expect(metricsFor("duration").map((m) => m.id)).toEqual(["longest", "totalTime"]);
    expect(metricsFor("duration")[0]!.compute([set({ durationSeconds: 60 }), set({ durationSeconds: 90 })])).toBe(90);
  });
});

describe("history", () => {
  it("lists finished sessions oldest first, filters by variant, skips discarded", async () => {
    await log([[100, 5]], "heavy");
    await log([[75, 10]], "light");
    await log([[105, 5]], "heavy");
    const gone = await startWorkout(db, U, clock);
    await addExercises(db, gone, [SQUAT], clock);
    await discardWorkout(db, gone.id, clock);

    const all = await exerciseHistory(db, U, SQUAT);
    expect(all.map((s) => s.sets[0]!.weightKg)).toEqual([100, 75, 105]);
    const heavy = await exerciseHistory(db, U, SQUAT, "heavy");
    expect(heavy.map((s) => s.sets[0]!.weightKg)).toEqual([100, 105]);
  });

  it("loads finished workouts only, without deleted rows or other users' workouts", async () => {
    const a = await log([[100, 5], [90, 5]]);
    const b = await log([[105, 5]]);
    const gone = await log([[110, 5]]);
    await db.workouts.update(gone.id, { deletedAt: "2026-12-01T00:00:00.000Z" });
    const other = await log([[200, 5]]);
    await db.workouts.update(other.id, { userId: "u2" });
    const active = await startWorkout(db, U, clock);
    await addExercises(db, active, [SQUAT], clock);
    const [weA] = await listWorkoutExercises(db, a.id);
    const [, second] = await listSets(db, weA!.id);
    await db.workoutSets.update(second!.id, { deletedAt: "2026-12-01T00:00:00.000Z" });

    for (const h of [await loadFinishedHistory(db, U), await loadFinishedHistory(db, U, SQUAT)]) {
      expect(h.workouts.map((w) => w.id)).toEqual([a.id, b.id]);
      expect(h.workoutExercises).toHaveLength(2);
      expect(h.setsByWorkoutExercise.get(weA!.id)!.map((s) => s.weightKg)).toEqual([100]);
      expect(h.sets.map((s) => s.weightKg).sort()).toEqual([100, 105]);
    }
  });

  it("returns workout detail with exercises and sets", async () => {
    const w = await log([[60, 10], [70, 8]]);
    const d = await workoutDetail(db, w.id);
    expect(d?.exercises).toHaveLength(1);
    expect(d?.exercises[0]!.sets.map((s) => s.reps)).toEqual([10, 8]);
  });

  it("groups by month", () => {
    const g = groupByMonth(["2026-12-10", "2026-12-01", "2026-11-20"], (d) => d, "en-GB");
    expect(g.map((x) => [x.month, x.items.length])).toEqual([["December 2026", 2], ["November 2026", 1]]);
  });
});
