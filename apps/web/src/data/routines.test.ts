import "fake-indexeddb/auto";
import type { TargetSet } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import {
  deleteRoutine,
  exercisesForVariant,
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
import { addSet, deleteSet, finishWorkout, listSets, listWorkoutExercises, toggleSetComplete, toggleWorkoutSuperset, updateExerciseNotes, updateSet } from "./workouts";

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

  it("starts with the planned sets and lines last time's up with them by type", async () => {
    const set = (over: Partial<TargetSet>): TargetSet => ({ setType: "normal", reps: 5, repsMax: null, weightKg: 100, durationSeconds: null, distanceM: null, ...over });
    const d = draft();
    const id = await saveRoutine(db, U, d, clock);
    const before = await startRoutineWorkout(db, U, id, "heavy", clock);
    await completeAll(before.id, 95, 5);

    // A warm-up is added to the plan afterwards, and two sets are dropped.
    const edited = toDraft((await getRoutineFull(db, id))!);
    edited.exercises[0]!.heavy = { sets: null, reps: null, weightKg: null, list: [set({ setType: "warmup", reps: 8, weightKg: 50 }), set({}), set({}), set({ setType: "dropset", weightKg: 80 })] };
    await saveRoutine(db, U, edited, clock);
    const saved = (await getRoutineFull(db, id))!;
    expect(saved.exercises[0]!.targets.heavy).toMatchObject({ targetSets: 3, targetReps: 5, targetWeightKg: 100 });
    expect(toDraft(saved).exercises[0]!.heavy.list).toHaveLength(4);

    const w = await startRoutineWorkout(db, U, id, "heavy", clock);
    const [we] = await listWorkoutExercises(db, w.id);
    expect((await listSets(db, we!.id)).map((s) => s.setType)).toEqual(["warmup", "normal", "normal", "dropset"]);
    // The warm-up wasn't done last time, so it shows the plan, never last time's working weight.
    const prev = await previousForWorkout(db, w, SQUAT);
    expect(prev.slice(0, 4).map((s) => s.weightKg)).toEqual([50, 95, 95, 95]);
  });

  it("keeps last time's warm-ups without taking a planned working set (#154)", async () => {
    const id = await saveRoutine(db, U, draft({ variantsEnabled: false }), clock);
    const start = async () => {
      const w = await startRoutineWorkout(db, U, id, "heavy", clock);
      const bench = (await listWorkoutExercises(db, w.id))[1]!;
      return { w, types: async () => (await listSets(db, bench.id)).map((s) => s.setType), bench };
    };
    const first = await start();
    expect(await first.types()).toEqual(["normal", "normal", "normal"]);
    // The first set becomes a warm-up, and two working sets are added: more than the plan's three.
    await updateSet(db, (await listSets(db, first.bench.id))[0]!.id, { setType: "warmup" }, clock);
    await addSet(db, first.bench, clock);
    await addSet(db, first.bench, clock);
    await completeAll(first.w.id, 80, 5);

    const second = await start();
    expect(await second.types()).toEqual(["warmup", "normal", "normal", "normal"]);
    const prev = await previousForWorkout(db, second.w, BENCH);
    expect(prev.map((s) => s.setType).slice(0, 4)).toEqual(await second.types());

    // Fewer working sets than planned last time: filled up to the plan again.
    for (const s of (await listSets(db, second.bench.id)).slice(2)) await deleteSet(db, s.id, clock);
    await completeAll(second.w.id, 80, 5);
    expect(await (await start()).types()).toEqual(["warmup", "normal", "normal", "normal"]);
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

  it("builds each session from 'both' exercises plus that variant's own (#6)", async () => {
    const PRESS = "00000000-0000-5000-8000-000000000004";
    const LUNGE = "00000000-0000-5000-8000-000000000005";
    const d = draft();
    d.exercises[0]!.variant = "heavy"; // squats on heavy days only
    d.exercises.push(
      { exerciseId: PRESS, notes: "", supersetGroup: 3, variant: "light", heavy: { sets: 1, reps: 1, weightKg: 1 }, light: { sets: 4, reps: 12, weightKg: 120 } },
      { exerciseId: LUNGE, notes: "", supersetGroup: 3, variant: "light", heavy: { sets: 1, reps: 1, weightKg: 1 }, light: { sets: 2, reps: 10, weightKg: 20 } },
    );
    // Bench (both) is linked with the heavy-only squat: on light days that superset has one exercise left.
    d.exercises[0]!.supersetGroup = 1;
    d.exercises[1]!.supersetGroup = 1;
    const id = await saveRoutine(db, U, d, clock);
    const full = (await getRoutineFull(db, id))!;
    expect(full.exercises.map((e) => e.re.variant)).toEqual(["heavy", null, "light", "light"]);
    expect(toDraft(full).exercises.map((e) => e.variant)).toEqual(["heavy", null, "light", "light"]);
    expect(exercisesForVariant(full, "heavy").map((e) => e.re.exerciseId)).toEqual([SQUAT, BENCH]);

    const heavy = await startRoutineWorkout(db, U, id, "heavy", clock);
    const hw = await listWorkoutExercises(db, heavy.id);
    expect(hw.map((x) => [x.exerciseId, x.position, x.supersetGroup])).toEqual([[SQUAT, 0, 1], [BENCH, 1, 1]]);
    await completeAll(heavy.id, 100, 5);

    const light = await startRoutineWorkout(db, U, id, "light", clock);
    const lw = await listWorkoutExercises(db, light.id);
    expect(lw.map((x) => [x.exerciseId, x.position, x.supersetGroup])).toEqual([[BENCH, 0, null], [PRESS, 1, 1], [LUNGE, 2, 1]]);
    // Light-only exercises get their light targets: 4 sets of leg press, prefilled from targets.
    expect(await listSets(db, lw[1]!.id)).toHaveLength(4);
    expect((await previousForWorkout(db, light, PRESS)).map((x) => [x.weightKg, x.reps])[0]).toEqual([120, 12]);
  });

  it("turning variants off makes every exercise 'both' and keeps light-only targets", async () => {
    const d = draft();
    d.exercises[1]!.variant = "light";
    const id = await saveRoutine(db, U, { ...d, variantsEnabled: false }, clock);
    const full = (await getRoutineFull(db, id))!;
    expect(full.exercises.map((e) => e.re.variant)).toEqual([null, null]);
    expect(full.exercises[1]!.targets.heavy?.targetReps).toBe(10);
    expect(exercisesForVariant(full, "light")).toHaveLength(2);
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
