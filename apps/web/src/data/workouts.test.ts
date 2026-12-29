import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import {
  addExercises,
  addSet,
  deleteSet,
  countIncompleteSets,
  discardWorkout,
  finishWorkout,
  getActiveWorkout,
  getPreviousSets,
  listSets,
  listWorkoutExercises,
  recentExerciseIds,
  recentWorkouts,
  restoreSet,
  startWorkout,
  toggleSetComplete,
  updateSet,
} from "./workouts";

const U = "user-1";
const SQUAT = "00000000-0000-5000-8000-000000000001";
const BENCH = "00000000-0000-5000-8000-000000000002";

let db: LiftlogDB;
let t = Date.parse("2026-12-01T10:00:00Z");
const clock = () => new Date((t += 1000));

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

async function logWorkout(sets: [number, number][]) {
  const w = await startWorkout(db, U, clock);
  await addExercises(db, w, [SQUAT], clock);
  const [we] = await listWorkoutExercises(db, w.id);
  while ((await listSets(db, we!.id)).length < sets.length) await addSet(db, we!, clock);
  const rows = await listSets(db, we!.id);
  for (const [i, [kg, reps]] of sets.entries()) {
    await updateSet(db, rows[i]!.id, { weightKg: kg, reps }, clock);
    await toggleSetComplete(db, (await db.workoutSets.get(rows[i]!.id))!, undefined, clock);
  }
  await finishWorkout(db, w.id, clock);
  return w;
}

describe("workouts", () => {
  it("puts a deleted set back where it was, and syncs that too", async () => {
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, [SQUAT], clock);
    const [we] = await listWorkoutExercises(db, w.id);
    while ((await listSets(db, we!.id)).length < 3) await addSet(db, we!, clock);
    const before = (await listSets(db, we!.id)).map((s) => s.id);
    await deleteSet(db, before[1]!, clock);
    expect((await listSets(db, we!.id)).map((s) => s.id)).toEqual([before[0], before[2]]);
    const deletedAt = (await db.workoutSets.get(before[1]!))!.updatedAt;
    await restoreSet(db, before[1]!, clock);
    expect((await listSets(db, we!.id)).map((s) => s.id)).toEqual(before);
    expect((await db.workoutSets.get(before[1]!))!.updatedAt > deletedAt).toBe(true);
  });

  it("only allows one active workout per user", async () => {
    const a = await startWorkout(db, U, clock);
    const b = await startWorkout(db, U, clock);
    expect(b.id).toBe(a.id);
    expect((await getActiveWorkout(db, U))?.id).toBe(a.id);
  });

  it("finds previous sets and pre-creates the same number of sets", async () => {
    await logWorkout([[100, 5], [100, 5], [90, 8]]);
    const prev = await getPreviousSets(db, U, SQUAT);
    expect(prev.map((s) => [s.weightKg, s.reps])).toEqual([[100, 5], [100, 5], [90, 8]]);

    const w2 = await startWorkout(db, U, clock);
    await addExercises(db, w2, [SQUAT, BENCH], clock);
    const [squat, bench] = await listWorkoutExercises(db, w2.id);
    expect(await listSets(db, squat!.id)).toHaveLength(3);
    expect(await listSets(db, bench!.id)).toHaveLength(1);
    // Previous excludes the current workout.
    expect(await getPreviousSets(db, U, BENCH, w2.id)).toEqual([]);
  });

  it("completing an empty set copies the previous values", async () => {
    await logWorkout([[100, 5]]);
    const w2 = await startWorkout(db, U, clock);
    await addExercises(db, w2, [SQUAT], clock);
    const [we] = await listWorkoutExercises(db, w2.id);
    const [set] = await listSets(db, we!.id);
    const [prev] = await getPreviousSets(db, U, SQUAT, w2.id);
    await toggleSetComplete(db, set!, prev, clock);
    const after = await db.workoutSets.get(set!.id);
    expect([after?.weightKg, after?.reps]).toEqual([100, 5]);
    expect(after?.completedAt).not.toBeNull();
    // Toggling again un-completes but keeps values.
    await toggleSetComplete(db, after!, prev, clock);
    expect((await db.workoutSets.get(set!.id))?.completedAt).toBeNull();
  });

  it("finishing drops incomplete sets and empty exercises", async () => {
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, [SQUAT, BENCH], clock);
    const [squat] = await listWorkoutExercises(db, w.id);
    await addSet(db, squat!, clock);
    const [s1] = await listSets(db, squat!.id);
    await updateSet(db, s1!.id, { weightKg: 60, reps: 10 }, clock);
    await toggleSetComplete(db, (await db.workoutSets.get(s1!.id))!, undefined, clock);
    expect(await countIncompleteSets(db, w.id)).toBe(2);

    expect(await finishWorkout(db, w.id, clock)).toBe(true);
    const wes = await listWorkoutExercises(db, w.id);
    expect(wes.map((we) => we.exerciseId)).toEqual([SQUAT]);
    expect(await listSets(db, squat!.id)).toHaveLength(1);
    expect(await getActiveWorkout(db, U)).toBeNull();

    const [summary] = await recentWorkouts(db, U);
    expect(summary).toMatchObject({ exerciseCount: 1, setCount: 1, volumeKg: 600 });
  });

  it("finishing with nothing logged discards the workout", async () => {
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, [SQUAT], clock);
    expect(await finishWorkout(db, w.id, clock)).toBe(false);
    expect((await db.workouts.get(w.id))?.deletedAt).not.toBeNull();
    expect(await recentWorkouts(db, U)).toEqual([]);
  });

  it("discard soft-deletes everything", async () => {
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, [SQUAT], clock);
    await discardWorkout(db, w.id, clock);
    expect(await getActiveWorkout(db, U)).toBeNull();
    expect(await listWorkoutExercises(db, w.id)).toEqual([]);
    expect((await db.workoutSets.toArray()).every((s) => s.deletedAt !== null)).toBe(true);
  });
});

describe("recentExerciseIds", () => {
  it("lists exercises from finished workouts, newest first, once each", async () => {
    const first = await startWorkout(db, U, clock);
    await addExercises(db, first, [SQUAT, BENCH], clock);
    await db.workouts.update(first.id, { finishedAt: clock().toISOString() });
    const second = await startWorkout(db, U, clock);
    await addExercises(db, second, [BENCH], clock);
    await db.workouts.update(second.id, { finishedAt: clock().toISOString() });
    const active = await startWorkout(db, U, clock);
    await addExercises(db, active, ["00000000-0000-5000-8000-000000000003"], clock);

    expect(await recentExerciseIds(db, U)).toEqual([BENCH, SQUAT]);
    expect(await recentExerciseIds(db, U, 1)).toEqual([BENCH]);
  });
});
