import "fake-indexeddb/auto";
import type { WorkoutSet } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { WORKOUT_VOLUME_TIERS, loggedVolume, workoutVolume, workoutVolumeTier } from "./workout-badges";
import { addExercises, addSet, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const set = (p: Partial<WorkoutSet>): WorkoutSet => ({
  id: crypto.randomUUID(), userId: "u1", workoutExerciseId: "x", position: 0, setType: "normal",
  weightKg: null, reps: null, durationSeconds: null, distanceM: null, rpe: null,
  completedAt: "2026-01-01T00:00:00Z", createdAt: "", updatedAt: "", deletedAt: null, ...p,
});

describe("workoutVolume", () => {
  it("sums weight × reps over working sets", () => {
    expect(workoutVolume([
      set({ weightKg: 100, reps: 5 }),
      set({ weightKg: 60, reps: 10, setType: "warmup" }),
      set({ weightKg: 80, reps: 8, setType: "dropset" }),
      set({ reps: 12 }),
      set({ durationSeconds: 60 }),
    ])).toBe(1140);
  });
});

describe("workoutVolumeTier", () => {
  it("nothing below the first tier", () => {
    expect(workoutVolumeTier(0)).toBeNull();
    expect(workoutVolumeTier(499.9)).toBeNull();
  });

  it("returns the highest tier reached", () => {
    expect(workoutVolumeTier(500)?.title).toBe("Grand piano");
    expect(workoutVolumeTier(1_245)?.title).toBe("Bison");
    expect(workoutVolumeTier(8_000)?.title).toBe("T. rex");
    expect(workoutVolumeTier(1_000_000)?.title).toBe("Fire engine");
  });

  it("tiers are in ascending order", () => {
    const kgs = WORKOUT_VOLUME_TIERS.map((t) => t.kg);
    expect(kgs).toEqual([...kgs].sort((a, b) => a - b));
  });
});

describe("loggedVolume", () => {
  it("counts only completed working sets of the workout", async () => {
    const db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    await db.open();
    const w = await startWorkout(db, "u1");
    await addExercises(db, w, ["00000000-0000-5000-8000-000000000001"]);
    const [we] = await listWorkoutExercises(db, w.id);
    await addSet(db, we!);
    const [a, b] = await listSets(db, we!.id);
    await updateSet(db, a!.id, { weightKg: 100, reps: 5 });
    await updateSet(db, b!.id, { weightKg: 100, reps: 5 });
    await toggleSetComplete(db, (await db.workoutSets.get(a!.id))!, undefined);
    expect(await loggedVolume(db, w.id)).toBe(500);
  });
});
