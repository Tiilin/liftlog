import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import {
  deleteRoutine,
  getRoutineFull,
  lastVariant,
  listRoutines,
  previousForWorkout,
  saveRoutine,
  startRoutineWorkout,
  suggestedVariant,
  toDraft,
  type RoutineDraft,
} from "./routines";
import { finishWorkout, listSets, listWorkoutExercises, toggleSetComplete, toggleWorkoutSuperset, updateExerciseNotes, updateSet } from "./workouts";

const U = "u1";
const SQUAT = "00000000-0000-5000-8000-000000000001";
const BENCH = "00000000-0000-5000-8000-000000000002";
let db: LiftlogDB;
let t = Date.parse("2026-12-14T17:00:00Z"); // Monday, ISO week 51
const clock = () => new Date((t += 60_000));

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

const draft = (over: Partial<RoutineDraft> = {}): RoutineDraft => ({
  name: "Legs",
  notes: "",
  variantsEnabled: true,
  alternation: "per_session",
  heavyWeekParity: "even",
  exercises: [
    { exerciseId: SQUAT, notes: "", supersetGroup: null, heavy: { sets: 5, reps: 5, weightKg: 100 }, light: { sets: 3, reps: 10, weightKg: 75 } },
    { exerciseId: BENCH, notes: "", supersetGroup: null, heavy: { sets: 3, reps: 5, weightKg: 80 }, light: { sets: 3, reps: 10, weightKg: 60 } },
  ],
  ...over,
});

async function completeAll(workoutId: string, kg: number, reps: number) {
  for (const we of await listWorkoutExercises(db, workoutId)) {
    for (const s of await listSets(db, we.id)) {
      await updateSet(db, s.id, { weightKg: kg, reps }, clock);
      await toggleSetComplete(db, s, undefined, clock);
    }
  }
  await finishWorkout(db, workoutId, clock);
}

describe("routines", () => {
  it("saves, edits (removing an exercise) and lists", async () => {
    const id = await saveRoutine(db, U, draft(), clock);
    const full = (await getRoutineFull(db, id))!;
    expect(full.exercises.map((e) => [e.targets.heavy?.targetReps, e.targets.light?.targetReps])).toEqual([[5, 10], [5, 10]]);

    const d = toDraft(full);
    d.exercises = d.exercises.slice(0, 1);
    d.variantsEnabled = false;
    await saveRoutine(db, U, d, clock);
    const after = (await getRoutineFull(db, id))!;
    expect(after.exercises).toHaveLength(1);
    expect(after.exercises[0]!.targets.light).toBeUndefined();
    expect((await listRoutines(db, U)).map((r) => r.routine.name)).toEqual(["Legs"]);

    await deleteRoutine(db, id, clock);
    expect(await listRoutines(db, U)).toEqual([]);
  });

  it("creates sets from targets and prefills from targets before any history", async () => {
    const id = await saveRoutine(db, U, draft(), clock);
    const w = await startRoutineWorkout(db, U, id, "light", clock);
    expect(w.variant).toBe("light");
    const [squat] = await listWorkoutExercises(db, w.id);
    expect(await listSets(db, squat!.id)).toHaveLength(3);
    const prev = await previousForWorkout(db, w, SQUAT);
    expect(prev.map((s) => [s.weightKg, s.reps])).toEqual([[75, 10], [75, 10], [75, 10]]);
  });

  it("prefills each variant from its own last session, and alternates per session", async () => {
    const id = await saveRoutine(db, U, draft(), clock);
    const routine = (await getRoutineFull(db, id))!.routine;
    expect(await suggestedVariant(db, routine)).toBe("heavy");

    const heavy = await startRoutineWorkout(db, U, id, "heavy", clock);
    await completeAll(heavy.id, 102.5, 5);
    expect(await lastVariant(db, id)).toBe("heavy");
    expect(await suggestedVariant(db, routine)).toBe("light");

    // Light day: previous comes from light targets, not from the heavy session.
    const light = await startRoutineWorkout(db, U, id, "light", clock);
    expect((await previousForWorkout(db, light, SQUAT))[0]?.weightKg).toBe(75);
    await completeAll(light.id, 77.5, 10);

    // Next heavy day: previous is the heavy session.
    const heavy2 = await startRoutineWorkout(db, U, id, "heavy", clock);
    const prev = await previousForWorkout(db, heavy2, SQUAT);
    expect(prev.map((s) => s.weightKg)).toEqual([102.5, 102.5, 102.5, 102.5, 102.5]);
  });

  it("uses ISO week parity for weekly alternation", async () => {
    const id = await saveRoutine(db, U, draft({ alternation: "weekly", heavyWeekParity: "even" }), clock);
    const routine = (await getRoutineFull(db, id))!.routine;
    expect(await suggestedVariant(db, routine, new Date(2026, 11, 17))).toBe("light"); // week 51
    expect(await suggestedVariant(db, routine, new Date(2026, 11, 22))).toBe("heavy"); // week 52
  });

  it("saves notes and supersets and carries them into the workout", async () => {
    const OHP = "00000000-0000-5000-8000-000000000003";
    const d = draft({ notes: "  Warm up: row 5 min  " });
    d.exercises[0]!.notes = "Total weight, one dumbbell per hand";
    d.exercises[1]!.supersetGroup = 7;
    d.exercises.push({ exerciseId: OHP, notes: "", supersetGroup: 7, heavy: { sets: 3, reps: 8, weightKg: 40 }, light: { sets: 3, reps: 12, weightKg: 30 } });
    const id = await saveRoutine(db, U, d, clock);

    const full = (await getRoutineFull(db, id))!;
    expect(full.routine.notes).toBe("Warm up: row 5 min");
    expect(full.exercises.map((e) => e.re.notes)).toEqual(["Total weight, one dumbbell per hand", null, null]);
    // Normalized: groups renumbered from 1.
    expect(full.exercises.map((e) => e.re.supersetGroup)).toEqual([null, 1, 1]);
    expect(toDraft(full).exercises.map((e) => e.supersetGroup)).toEqual([null, 1, 1]);

    const w = await startRoutineWorkout(db, U, id, "heavy", clock);
    const wes = await listWorkoutExercises(db, w.id);
    expect(wes.map((x) => [x.notes, x.supersetGroup])).toEqual([["Total weight, one dumbbell per hand", null], [null, 1], [null, 1]]);

    // Editing in the workout never touches the routine.
    await updateExerciseNotes(db, wes[1]!.id, "Felt heavy", clock);
    await toggleWorkoutSuperset(db, wes[0]!.id, clock);
    const after = await listWorkoutExercises(db, w.id);
    expect(after.map((x) => [x.notes, x.supersetGroup])).toEqual([["Total weight, one dumbbell per hand", 1], ["Felt heavy", 1], [null, 1]]);
    await toggleWorkoutSuperset(db, wes[1]!.id, clock);
    expect((await listWorkoutExercises(db, w.id)).map((x) => x.supersetGroup)).toEqual([1, 1, null]);
    expect((await getRoutineFull(db, id))!.exercises.map((e) => e.re.notes)).toEqual(["Total weight, one dumbbell per hand", null, null]);
  });

  it("treats rows saved before notes/supersets existed as empty", async () => {
    const id = await saveRoutine(db, U, draft(), clock);
    const full = (await getRoutineFull(db, id))!;
    for (const e of full.exercises) {
      await db.routineExercises.update(e.re.id, (row) => {
        delete (row as Partial<typeof row>).notes;
        delete (row as Partial<typeof row>).supersetGroup;
      });
    }
    const d = toDraft((await getRoutineFull(db, id))!);
    expect(d.exercises.map((e) => [e.notes, e.supersetGroup])).toEqual([["", null], ["", null]]);
    const w = await startRoutineWorkout(db, U, id, "heavy", clock);
    expect((await listWorkoutExercises(db, w.id)).map((x) => [x.notes, x.supersetGroup])).toEqual([[null, null], [null, null]]);
  });
});
