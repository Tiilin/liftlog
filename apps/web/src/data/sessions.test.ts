import "fake-indexeddb/auto";
import type { Circuit, SessionPart, Workout } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { makeExercise } from "../test-fixtures";
import { LiftlogDB } from "./db";
import { workoutFacts } from "./profile-stats";
import { DEFAULT_HEAVY, heavySets } from "./heavy-plan";
import { completePart } from "./prefill";
import { workoutSteps } from "./progression";
import { getWorkoutRest } from "./rest";
import { detach, expand, type KnownRoutine } from "./routine-kind";
import { finishedRoutineWorkouts, getRoutineFull, previousForWorkout, saveRoutine, startRoutineWorkout, toDraft, type RoutineDraft } from "./routines";
import { addPart, endCircuit, circuitRun, nextPart, patchPart, phaseAt, sessionFromWorkout, startCircuit, startSession } from "./sessions";
import { buildSummary } from "./social";
import { addExercises, countIncompleteSets, finishWorkout, getActiveWorkout, getPreviousSets, listSets, listWorkoutExercises, toggleSetComplete, updateSet } from "./workouts";

const U = "u1";
const SQUAT = "00000000-0000-5000-8000-000000000001";
const PRESS = "00000000-0000-5000-8000-000000000002";
const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;

const base: RoutineDraft = { name: "", notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", exercises: [] };
const planned = (exerciseId: string, sets: number, reps: number, weightKg: number | null, partId?: string): RoutineDraft["exercises"][number] => ({
  exerciseId, notes: "", supersetGroup: null, restSeconds: 150, partId, heavy: { sets, reps, weightKg }, light: { sets, reps, weightKg },
});
const part = (n: number, kind: SessionPart["kind"], more: Partial<SessionPart> = {}): SessionPart => ({ id: id(n), kind, name: kind, minutes: null, ...more });
const circuit = (over: Partial<Circuit> = {}): Circuit => ({
  rounds: 3, clock: null, between: 60, moves: [{ exerciseId: SQUAT, name: "Squat", amount: 15, unit: "reps", kg: 20 }, { exerciseId: PRESS, name: "Press", amount: 10, unit: "reps", kg: null }], ...over,
});

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`sessions-${crypto.randomUUID()}`);
  await db.open();
  await db.exercises.bulkAdd([makeExercise({ id: SQUAT, name: "Squat", primaryMuscles: ["quadriceps"] }), makeExercise({ id: PRESS, name: "Press", primaryMuscles: ["shoulders"] })]);
});

const active = async () => (await getActiveWorkout(db, U)) as Workout;
const inPart = async (w: Workout, partId: string) => Promise.all((await listWorkoutExercises(db, w.id)).filter((we) => we.partId === partId).map(async (we) => ({ we, sets: await listSets(db, we.id) })));
/** Ticks every set of a part, with these numbers. */
async function doPart(w: Workout, partId: string, weightKg: number, reps: number) {
  for (const { sets } of await inPart(w, partId)) for (const s of sets) {
    await updateSet(db, s.id, { weightKg, reps });
    await toggleSetComplete(db, s, undefined);
  }
  await patchPart(db, w.id, partId, { state: "done" });
}
const known = async (...ids: string[]): Promise<Map<string, KnownRoutine>> =>
  new Map(await Promise.all(ids.map(async (r) => { const full = (await getRoutineFull(db, r))!; return [r, { draft: toDraft(full), kind: full.routine.type === "circuit" ? "circuit" : "strength", day: "heavy" }] as [string, KnownRoutine]; })));

describe("a session", () => {
  it("starts as one workout, with the planned numbers and without the parts left out", async () => {
    await startSession(db, U, { ...base, name: "Saturday", parts: [part(1, "warmup"), part(2, "strength"), part(3, "circuit", { circuit: circuit() })], exercises: [planned(SQUAT, 2, 5, 100, id(2))] }, new Set([id(1)]));
    const w = await active();
    expect(w.session).toMatchObject({ name: "Saturday", parts: [{ id: id(2) }, { id: id(3) }] });
    const [strength] = await inPart(w, id(2));
    expect(strength!.sets.map((s) => [s.weightKg, s.reps, s.completedAt])).toEqual([[100, 5, null], [100, 5, null]]);
    expect(await getWorkoutRest(db, strength!.we)).toBe(150);
    expect((await inPart(w, id(3))).map(({ sets }) => sets.map((s) => [s.weightKg, s.reps]))).toEqual([Array(3).fill([20, 15]), Array(3).fill([null, 10])]);
  });

  it("holds what its routines hold now, and leaves out one that is gone", async () => {
    const r = await saveRoutine(db, U, { ...base, name: "Legs", exercises: [planned(SQUAT, 3, 5, 100)] });
    const c = await saveRoutine(db, U, { ...base, name: "Core", type: "circuit", parts: [part(9, "circuit", { circuit: circuit() })] });
    const plan: RoutineDraft = { ...base, name: "S", type: "session", parts: [part(1, "strength", { routineId: r }), part(2, "circuit", { routineId: c }), part(3, "strength", { routineId: id(99) })] };
    await saveRoutine(db, U, { ...toDraft((await getRoutineFull(db, r))!), exercises: [planned(SQUAT, 4, 5, 110)] });
    const whole = expand(plan, await known(r, c));
    expect(whole.parts!.map((p) => [p.id, p.name, p.circuit?.rounds])).toEqual([[id(1), "Legs", undefined], [id(2), "Core", 3]]);
    expect(whole.exercises.map((e) => [e.partId, e.heavy.sets, e.heavy.weightKg])).toEqual([[id(1), 4, 110]]);
    const own = detach(plan.parts![0]!, await known(r, c));
    expect(own.part).toMatchObject({ id: id(1), routineId: null, name: "Legs" });
    expect(own.exercises).toHaveLength(1);
  });

  it("goes on to the first part left, also one passed earlier", () => {
    const parts = [part(1, "warmup"), part(2, "strength", { state: "done" }), part(3, "circuit")];
    expect(nextPart(parts, id(2))?.id).toBe(id(3));
    expect(nextPart(parts, id(3))?.id).toBe(id(1));
    expect(nextPart(parts.map((p) => ({ ...p, state: "done" as const })))).toBeNull();
  });

  it("is kept without any sets when a part is done, and warns only about sets in begun parts", async () => {
    await startSession(db, U, { ...base, name: "S", parts: [part(1, "warmup"), part(2, "strength"), part(3, "strength")], exercises: [planned(SQUAT, 3, 5, 100, id(2)), planned(PRESS, 3, 5, 40, id(3))] });
    const w = await active();
    expect(await countIncompleteSets(db, w.id)).toBe(0);
    await toggleSetComplete(db, (await inPart(w, id(2)))[0]!.sets[0]!, undefined);
    expect(await countIncompleteSets(db, w.id)).toBe(2);
    await toggleSetComplete(db, (await inPart(w, id(2)))[0]!.sets[0]!, undefined);
    await patchPart(db, w.id, id(1), { state: "done" });
    expect(await finishWorkout(db, w.id)).toBe(true);
  });

  it("ticks the sets left in a part with the numbers shown, once, and only there", async () => {
    await startSession(db, U, { ...base, name: "S", parts: [part(1, "strength"), part(2, "strength")], exercises: [planned(SQUAT, 3, 5, 100, id(1)), planned(PRESS, 2, 5, 40, id(2))] });
    const w = await active();
    const [first, second] = (await inPart(w, id(1)))[0]!.sets;
    await updateSet(db, first!.id, { weightKg: 90, reps: 4 });
    await toggleSetComplete(db, first!, undefined);
    await updateSet(db, second!.id, { reps: 6 });
    await Promise.all([completePart(db, w, id(1)), completePart(db, w, id(1))]);
    expect((await inPart(w, id(1)))[0]!.sets.map((s) => [s.weightKg, s.reps, !!s.completedAt])).toEqual([[90, 4, true], [100, 6, true], [100, 5, true]]);
    expect((await inPart(w, id(2)))[0]!.sets.every((s) => !s.completedAt)).toBe(true);
  });

  it("takes the weights of a heavy set and its back-off sets, and leaves a set without numbers", async () => {
    const heavy = { sets: 3, reps: 3, weightKg: null, list: heavySets({ ...DEFAULT_HEAVY[3], back: { sets: 2, reps: 3, share: 0.9 } }) };
    await startSession(db, U, { ...base, name: "S", parts: [part(1, "strength")], exercises: [{ ...planned(SQUAT, 3, 3, null, id(1)), heavy, light: heavy }] });
    const w = await active();
    const { we, sets } = (await inPart(w, id(1)))[0]!;
    const top = sets.find((s) => s.setType !== "warmup")!;
    await updateSet(db, top.id, { weightKg: 100 });
    await addExercises(db, w, [PRESS], undefined, id(1));
    await completePart(db, w, id(1));
    expect((await listSets(db, we.id)).filter((s) => s.setType !== "warmup").map((s) => [s.weightKg, s.reps, !!s.completedAt])).toEqual([[100, 3, true], [90, 3, true], [90, 3, true]]);
    expect((await inPart(w, id(1)))[1]!.sets.some((s) => s.completedAt)).toBe(false);
  });

  it("an ordinary workout becomes one when a part is added, and can be saved to do again", async () => {
    const r = await saveRoutine(db, U, { ...base, name: "Legs", exercises: [planned(SQUAT, 1, 5, 100)] });
    const w = await startRoutineWorkout(db, U, r, "heavy");
    await addPart(db, w.id, part(5, "circuit", { name: "Core", circuit: circuit() }), []);
    const now = await active();
    expect(now.session).toMatchObject({ name: "Legs + Core", parts: [{ kind: "strength", routineId: r }, { id: id(5) }] });
    const first = now.session!.parts[0]!.id;
    await doPart(now, first, 100, 5);
    await doPart(now, id(5), 20, 15);
    await finishWorkout(db, w.id);
    const again = (await sessionFromWorkout(db, (await db.workouts.get(w.id))!))!;
    expect(again).toMatchObject({ type: "session", parts: [{ routineId: r }, { circuit: { rounds: 3 }, routineId: null }], exercises: [] });
    expect(again.parts![1]).not.toHaveProperty("state");
    expect((await buildSummary(db, U, { weeklyGoal: 3, shareProfile: true, shareRecords: false })).lastWorkout?.label).toBe("Legs + Core");
  });
});

describe("a circuit", () => {
  it("knows by the clock which exercise it is", () => {
    const c = circuit({ rounds: 2, clock: { work: 40, rest: 20 }, between: 60 });
    const at = (s: number) => phaseAt(c, s * 1000);
    expect(at(0)).toMatchObject({ index: 0, leftMs: 40_000 });
    expect(at(45)).toMatchObject({ index: 1, leftMs: 15_000 });
    // Two exercises, then a minute between the rounds.
    expect(at(100)).toMatchObject({ index: 3, leftMs: 60_000 });
    // No rest after the last exercise.
    expect(at(259)).toMatchObject({ leftMs: 1000 });
    expect(at(260)).toBeNull();
  });

  it("logs a set per exercise and round, as far as it got", async () => {
    await startSession(db, U, { ...base, name: "Core", parts: [part(1, "circuit", { circuit: circuit() })] });
    const w = await active();
    await startCircuit(db, w.id, w.session!.parts[0]!, 0, Date.now() - 90_000);
    await endCircuit(db, (await circuitRun.get(db))!, w.session!.parts[0]!, 3);
    expect((await inPart(w, id(1))).map(({ sets }) => sets.map((s) => !!s.completedAt))).toEqual([[true, true, false], [true, false, false]]);
    expect((await active()).session!.parts[0]).toMatchObject({ state: "done", seconds: expect.closeTo(90, -1) });
    expect(await circuitRun.get(db)).toBeNull();
  });
});

describe("circuit sets stay out of what to lift", () => {
  /** Heavy squats, and the same exercise with 20 kg in a circuit after it. */
  async function legsAndCircuit(r: string) {
    await startSession(db, U, expand({ ...base, name: "S", parts: [part(1, "strength", { routineId: r }), part(2, "circuit", { circuit: circuit() })] }, await known(r)));
    const w = await active();
    await doPart(w, id(1), 100, 6);
    await doPart(w, id(2), 20, 15);
    await finishWorkout(db, w.id);
    return w;
  }

  it("the next time takes strength from strength and the circuit from the circuit", async () => {
    const r = await saveRoutine(db, U, { ...base, name: "Legs", exercises: [planned(SQUAT, 3, 5, 95)] });
    const done = await legsAndCircuit(r);
    expect((await finishedRoutineWorkouts(db, r)).map((w) => w.id)).toEqual([done.id]);
    expect((await getPreviousSets(db, U, SQUAT)).map((s) => s.weightKg)).toEqual([100, 100, 100]);

    const alone = await startRoutineWorkout(db, U, r, "heavy");
    expect((await previousForWorkout(db, alone, SQUAT)).map((s) => [s.weightKg, s.reps])).toEqual(Array(3).fill([100, 6]));
    expect((await workoutSteps(db, alone)).get(SQUAT)).toMatchObject({ kind: "up", weightKg: 102.5 });
    await addPart(db, alone.id, part(5, "circuit", { circuit: circuit() }), []);
    expect((await previousForWorkout(db, await active(), SQUAT, id(5))).map((s) => s.weightKg)).toEqual([20, 20, 20]);
  });

  it("a set of the circuit isn't compared with the heavy ones", async () => {
    const r = await saveRoutine(db, U, { ...base, name: "Legs", exercises: [planned(SQUAT, 3, 5, 95)] });
    await legsAndCircuit(r);
    expect((await workoutFacts(db, U))[0]).toMatchObject({ exerciseSets: [{ sets: 3 }, { sets: 3 }, { sets: 3 }], volumeKg: 3 * 100 * 6 + 3 * 20 * 15 + 3 * 20 * 15 });
  });
});
