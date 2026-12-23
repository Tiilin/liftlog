import "fake-indexeddb/auto";
import { expandTarget, type Exercise, type TargetSet } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { previousForWorkout, saveRoutine, startRoutineWorkout } from "./routines";
import { defaultTarget, describeSets, effectiveTracking, setTracking, trackingOverrides } from "./tracking";

const U = "user-1";
const PLANK = "00000000-0000-5000-8000-000000000004";
let db: LiftlogDB;

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

describe("tracking", () => {
  it("describes sets the way each exercise is logged", () => {
    const words = (list: TargetSet[], tracking: Parameters<typeof describeSets>[1]) => describeSets(list, tracking).map((p) => `${p.value} ${p.unit}`).join(", ");
    expect(words(expandTarget(defaultTarget("weight_reps")), "weight_reps")).toBe("3 sets, 8 reps");
    expect(words(expandTarget({ sets: 3, reps: 5, weightKg: 100 }), "weight_reps")).toBe("3 sets, 5 reps, 100 kg");
    expect(words(expandTarget(defaultTarget("reps_only")), "reps_only")).toBe("3 sets, 10 reps");
    expect(words(expandTarget(defaultTarget("duration")), "duration")).toBe("3 sets, 45 s");
    expect(words(expandTarget({ sets: 2, durationSeconds: 90 }), "duration")).toBe("2 sets, 1:30 min");
    expect(words(expandTarget({ sets: 1, durationSeconds: 1800, distanceM: 8000 }), "distance_duration")).toBe("1 set, 30 min, 8 km");
    expect(words(expandTarget({ sets: 4, distanceM: 25, weightKg: 60 }), "weight_distance")).toBe("4 sets, 25 m, 60 kg");
    expect(words(expandTarget({ sets: 3 }), "weight_reps")).toBe("3 sets");
  });

  it("describes sets that differ as spans, with warm-ups apart", () => {
    const set = (over: Partial<TargetSet>): TargetSet => ({ setType: "normal", reps: 8, repsMax: null, weightKg: 60, durationSeconds: null, distanceM: null, ...over });
    const words = (list: TargetSet[], tracking: Parameters<typeof describeSets>[1] = "weight_reps") => describeSets(list, tracking).map((p) => `${p.value} ${p.unit}`).join(", ");
    expect(words([set({ setType: "warmup", weightKg: 30 }), set({ repsMax: 12 }), set({ weightKg: 70 })])).toBe("2 sets, 8–12 reps, 60–70 kg, +1 warm-up");
    expect(words([set({ durationSeconds: 45 }), set({ durationSeconds: 75 })], "duration")).toBe("2 sets, 0:45–1:15 min");
    expect(words([set({ setType: "warmup" })])).toBe("8 reps, 60 kg, +1 warm-up");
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

describe("save a workout as a routine", () => {
  it("takes the exercises and what was actually done, skipping warm-ups", async () => {
    const { addExercises, addSet, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } = await import("./workouts");
    const { draftFromWorkout } = await import("./routines");
    const SQUAT = "00000000-0000-5000-8000-000000000001";
    let t = Date.parse("2026-12-18T10:00:00Z");
    const clock = () => new Date((t += 1000));
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, [SQUAT, PLANK], clock);
    const [squat, plank] = await listWorkoutExercises(db, w.id);
    for (let i = 0; i < 3; i++) await addSet(db, squat!, clock);
    await addSet(db, plank!, clock);
    const s = await listSets(db, squat!.id);
    const rows: [string, number, number][] = [["warmup", 60, 10], ["normal", 100, 5], ["normal", 105, 5], ["normal", 105, 4]];
    for (const [i, [type, kg, reps]] of rows.entries()) {
      await updateSet(db, s[i]!.id, { setType: type as "normal", weightKg: kg, reps }, clock);
      await toggleSetComplete(db, (await db.workoutSets.get(s[i]!.id))!, undefined, clock);
    }
    for (const [i, x] of (await listSets(db, plank!.id)).entries()) {
      await updateSet(db, x.id, { durationSeconds: i === 0 ? 40 : 55 }, clock);
      await toggleSetComplete(db, (await db.workoutSets.get(x.id))!, undefined, clock);
    }
    await db.workouts.update(w.id, { notes: "Push day\n\nFelt good" });
    await finishWorkout(db, w.id, clock);

    const draft = (await draftFromWorkout(db, w.id))!;
    expect(draft.name).toBe("Push day");
    expect(draft.exercises.map((e) => e.exerciseId)).toEqual([SQUAT, PLANK]);
    expect(draft.exercises[0]!.heavy).toMatchObject({ sets: 3, reps: 5, weightKg: 105 });
    expect(draft.exercises[1]!.heavy).toMatchObject({ sets: 2, durationSeconds: 55 });
  });
});
