import { describe, expect, it } from "vitest";
import { buildRoutineRows, buildWorkoutRows, existingRoutine, expandTarget, type RoutineInput, type TargetSet } from "../src";

const ctx = () => {
  let n = 0;
  return { userId: "u1", now: "2026-12-19T10:00:00.000Z", newId: () => `id-${++n}` };
};
const heavy = { sets: 5, reps: 5, weightKg: 100 };
const base = (over: Partial<RoutineInput> = {}): RoutineInput => ({
  name: "  Legs  ",
  notes: "  ",
  variantsEnabled: true,
  alternation: "weekly",
  heavyWeekParity: "even",
  exercises: [{ exerciseId: "squat", heavy }],
  ...over,
});

describe("buildRoutineRows", () => {
  it("trims text, numbers supersets from 1 and suggests light targets from heavy", () => {
    const rows = buildRoutineRows(
      "r1",
      base({
        exercises: [
          { exerciseId: "a", heavy, supersetGroup: 7 },
          { exerciseId: "b", heavy, supersetGroup: 7, notes: " cue " },
          { exerciseId: "c", heavy, supersetGroup: 3 },
        ],
      }),
      ctx(),
    );
    expect(rows.routine).toMatchObject({ id: "r1", userId: "u1", name: "Legs", notes: null, createdAt: "2026-12-19T10:00:00.000Z", deletedAt: null });
    expect(rows.routineExercises.map((e) => [e.position, e.supersetGroup, e.notes])).toEqual([
      [0, 1, null],
      [1, 1, "cue"],
      [2, null, null], // a lone exercise isn't a superset
    ]);
    expect(rows.targets.filter((t) => t.routineExerciseId === rows.routineExercises[0]!.id).map((t) => [t.variant, t.targetReps, t.targetWeightKg])).toEqual([
      ["heavy", 5, 100],
      ["light", 8, 75],
    ]);
  });

  it("keeps the variant scope only while variants are on; a light-only exercise keeps its light targets", () => {
    const light = { sets: 3, reps: 12, weightKg: 60 };
    const on = buildRoutineRows("r1", base({ exercises: [{ exerciseId: "a", heavy, light, variant: "light" }] }), ctx());
    expect(on.routineExercises[0]!.variant).toBe("light");

    const off = buildRoutineRows("r1", base({ variantsEnabled: false, exercises: [{ exerciseId: "a", heavy, light, variant: "light" }] }), ctx());
    expect(off.routineExercises[0]!.variant).toBeNull();
    expect(off.targets).toEqual([expect.objectContaining({ variant: "heavy", targetReps: 12, targetWeightKg: 60 })]);
  });

  it("reuses ids and createdAt on edit, keeps rest when not given, and drops light targets when variants turn off", () => {
    const first = buildRoutineRows("r1", base({ exercises: [{ exerciseId: "a", heavy, restSeconds: 120 }] }), ctx());
    const existing = existingRoutine({ createdAt: "2026-01-01T00:00:00.000Z" }, first.routineExercises, first.targets);
    const reId = first.routineExercises[0]!.id;
    const lightId = first.targets.find((t) => t.variant === "light")!.id;

    const edit = buildRoutineRows("r1", base({ variantsEnabled: false, exercises: [{ id: reId, exerciseId: "a", heavy: { ...heavy, reps: 3 } }] }), { ...ctx(), now: "2026-12-20T10:00:00.000Z" }, existing);
    expect(edit.routine.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(edit.routineExercises[0]).toMatchObject({ id: reId, restSeconds: 120, createdAt: "2026-12-19T10:00:00.000Z", updatedAt: "2026-12-20T10:00:00.000Z" });
    expect(edit.targets).toEqual([expect.objectContaining({ id: first.targets[0]!.id, variant: "heavy", targetReps: 3 })]);
    expect(edit.obsoleteTargetIds).toEqual([lightId]);
  });

  it("stores a plan set by set with totals from its working sets, and suggests light from it", () => {
    const set = (over: Partial<TargetSet>): TargetSet => ({ setType: "normal", reps: 5, repsMax: null, weightKg: 100, durationSeconds: null, distanceM: null, ...over });
    const list = [set({ setType: "warmup", reps: 8, weightKg: 50 }), set({ repsMax: 8 }), set({ repsMax: 8 })];
    const [h, l] = buildRoutineRows("r1", base({ exercises: [{ exerciseId: "a", heavy: { sets: 99, list } }] }), ctx()).targets;
    expect(h).toMatchObject({ variant: "heavy", targetSets: 2, targetReps: 5, targetWeightKg: 100, sets: list });
    expect(l).toMatchObject({ variant: "light", targetSets: 2, targetReps: 8, targetWeightKg: 75 });
    expect(l!.sets?.map((s) => [s.setType, s.reps, s.repsMax, s.weightKg])).toEqual([["warmup", 13, null, 37.5], ["normal", 8, 13, 75], ["normal", 8, 13, 75]]);
  });

  it("leaves the list out when every set is the same", () => {
    const list = expandTarget(heavy);
    expect(list).toHaveLength(5);
    const [h] = buildRoutineRows("r1", base({ exercises: [{ exerciseId: "a", heavy: { sets: 1, list } }] }), ctx()).targets;
    expect(h).toMatchObject({ targetSets: 5, targetReps: 5, targetWeightKg: 100, sets: null });
  });
});

describe("buildWorkoutRows", () => {
  it("builds a workout with exercises in order, normalized supersets and the given sets", () => {
    const rows = buildWorkoutRows(
      {
        startedAt: "2026-12-19T09:00:00.000Z",
        finishedAt: "2026-12-19T10:00:00.000Z",
        notes: " Legs ",
        exercises: [
          { exerciseId: "a", supersetGroup: 4, sets: [{ setType: "warmup", weightKg: 60, reps: 8, completedAt: "2026-12-19T10:00:00.000Z" }, {}] },
          { exerciseId: "b", supersetGroup: 4, sets: [{ reps: 10 }] },
        ],
      },
      ctx(),
    );
    expect(rows.workout).toMatchObject({ userId: "u1", routineId: null, variant: null, notes: "Legs", finishedAt: "2026-12-19T10:00:00.000Z" });
    expect(rows.workoutExercises.map((e) => [e.workoutId, e.position, e.supersetGroup])).toEqual([
      [rows.workout.id, 0, 1],
      [rows.workout.id, 1, 1],
    ]);
    expect(rows.workoutSets.map((s) => [s.position, s.setType, s.weightKg, s.reps, s.completedAt])).toEqual([
      [0, "warmup", 60, 8, "2026-12-19T10:00:00.000Z"],
      [1, "normal", null, null, null],
      [0, "normal", null, 10, null],
    ]);
  });
});
