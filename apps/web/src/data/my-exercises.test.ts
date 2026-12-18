import type { Workout, WorkoutExercise, WorkoutSet } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { makeExercise } from "../test-fixtures";
import { aggregateMyExercises, filterMyExercises, sortMyExercises } from "./my-exercises";

const sync = { userId: "u", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", deletedAt: null };
let id = 0;
const uuid = () => `10000000-0000-4000-8000-${String(++id).padStart(12, "0")}`;

const workout = (startedAt: string, p: Partial<Workout> = {}): Workout => ({
  id: uuid(), routineId: null, variant: null, startedAt, finishedAt: startedAt, notes: null, ...sync, ...p,
});
const we = (w: Workout, exerciseId: string, p: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: uuid(), workoutId: w.id, exerciseId, position: 0, notes: null, supersetGroup: null, ...sync, ...p,
});
const set = (e: WorkoutExercise, p: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: uuid(), workoutExerciseId: e.id, position: 0, setType: "normal", weightKg: null, reps: null,
  durationSeconds: null, distanceM: null, rpe: null, completedAt: "2026-12-01T10:05:00.000Z", ...sync, ...p,
});

const squat = makeExercise({ name: "Barbell Squat" });
const pushup = makeExercise({ name: "Pushups", trackingType: "reps_only" });
const plank = makeExercise({ name: "Plank", trackingType: "duration" });
const exercises = new Map([squat, pushup, plank].map((e) => [e.id, e]));
const run = (workouts: Workout[], wes: WorkoutExercise[], sets: WorkoutSet[], overrides = new Map()) =>
  aggregateMyExercises({ workouts, workoutExercises: wes, sets, exercises, overrides });

describe("my exercises", () => {
  it("counts sessions, the last date and the best per tracking type", () => {
    const w1 = workout("2026-12-01T10:00:00.000Z");
    const w2 = workout("2026-12-08T10:00:00.000Z");
    const s1 = we(w1, squat.id), s2 = we(w2, squat.id), p1 = we(w1, pushup.id), k2 = we(w2, plank.id);
    const list = run([w1, w2], [s1, s2, p1, k2], [
      set(s1, { weightKg: 100, reps: 5 }),
      set(s2, { weightKg: 105, reps: 3 }),
      set(p1, { reps: 20 }),
      set(p1, { reps: 25 }),
      set(k2, { durationSeconds: 90 }),
    ]);
    // Newest first, then by name.
    expect(list.map((e) => e.exercise?.name)).toEqual(["Barbell Squat", "Plank", "Pushups"]);
    const sq = list[0]!;
    expect(sq.sessions).toBe(2);
    expect(sq.lastPerformed).toBe(w2.startedAt);
    expect(sq.best?.metric.id).toBe("e1rm");
    expect(sq.best?.value).toBeCloseTo(116.67, 1); // 100 × (1 + 5/30)
    expect(list[1]!.best).toMatchObject({ value: 90, metric: { id: "longest" } });
    expect(list[2]!.best).toMatchObject({ value: 25, metric: { id: "bestReps" } });
  });

  it("ignores deleted and unfinished workouts, warm-ups and incomplete sets", () => {
    const deleted = workout("2026-12-01T10:00:00.000Z", { deletedAt: "2026-12-02T10:00:00.000Z" });
    const active = workout("2026-12-03T10:00:00.000Z", { finishedAt: null });
    const warmOnly = workout("2026-12-04T10:00:00.000Z");
    const ok = workout("2026-12-05T10:00:00.000Z");
    const a = we(deleted, squat.id), b = we(active, squat.id), c = we(warmOnly, squat.id), d = we(ok, pushup.id);
    const list = run([deleted, active, warmOnly, ok], [a, b, c, d], [
      set(a, { weightKg: 200, reps: 1 }),
      set(b, { weightKg: 200, reps: 1 }),
      set(c, { weightKg: 60, reps: 5, setType: "warmup" }),
      set(d, { reps: 10, completedAt: null }),
      set(d, { reps: 8 }),
      set(d, { reps: 50, deletedAt: "2026-12-05T11:00:00.000Z" }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ exerciseId: pushup.id, sessions: 1, best: { value: 8 } });
  });

  it("counts an exercise twice in one workout as one session", () => {
    const w = workout("2026-12-01T10:00:00.000Z");
    const a = we(w, squat.id), b = we(w, squat.id, { position: 1 });
    const list = run([w], [a, b], [set(a, { weightKg: 80, reps: 5 }), set(b, { weightKg: 90, reps: 1 })]);
    expect(list[0]!.sessions).toBe(1);
  });

  it("uses the user's Log as override and falls back to reps without weights", () => {
    const w = workout("2026-12-01T10:00:00.000Z");
    const a = we(w, squat.id);
    const asReps = run([w], [a], [set(a, { reps: 12 })], new Map([[squat.id, "reps_only"]]));
    expect(asReps[0]).toMatchObject({ tracking: "reps_only", best: { value: 12, metric: { id: "bestReps" } } });
    const noWeight = run([w], [a], [set(a, { reps: 12 })]);
    expect(noWeight[0]).toMatchObject({ tracking: "weight_reps", best: { value: 12, metric: { id: "bestReps" } } });
  });

  it("sorts by name or sessions and filters by search", () => {
    const w1 = workout("2026-12-01T10:00:00.000Z");
    const w2 = workout("2026-12-08T10:00:00.000Z");
    const s1 = we(w1, squat.id), s2 = we(w2, squat.id), p2 = we(w2, plank.id);
    const list = run([w1, w2], [s1, s2, p2], [set(s1, { weightKg: 50, reps: 5 }), set(s2, { weightKg: 50, reps: 5 }), set(p2, { durationSeconds: 30 })]);
    expect(sortMyExercises(list, "name").map((e) => e.exercise?.name)).toEqual(["Barbell Squat", "Plank"]);
    expect(sortMyExercises(list, "sessions")[0]!.exercise?.name).toBe("Barbell Squat");
    expect(filterMyExercises(list, "squat barbell").map((e) => e.exercise?.name)).toEqual(["Barbell Squat"]);
    expect(filterMyExercises(list, "  ")).toHaveLength(2);
  });
});
