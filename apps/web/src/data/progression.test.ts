import "fake-indexeddb/auto";
import type { Exercise, TargetSet, TrackingType, WorkoutSet } from "@liftlog/shared";
import { liveQuery } from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { exerciseGoals, followGoal, goalDate, saveGoals, WINDOW, type Goal } from "./goals";
import { workoutFacts } from "./profile-stats";
import { fillFrom, goalSteps, nextStep, routineSteps, stepText, weightStep, workoutSteps, type Session } from "./progression";
import { getRoutineFull, saveRoutine, startRoutineWorkout, type RoutineDraft } from "./routines";
import { finishWorkout, listSets, listWorkoutExercises, toggleSetComplete, updateSet } from "./workouts";

const NOW = Date.parse("2026-12-25T12:00:00Z");
const WEEK = 7 * 86_400_000;
const ago = (weeks: number) => new Date(NOW - weeks * WEEK).toISOString();

const squat = { equipment: "barbell", primaryMuscles: ["quadriceps"] } as Exercise;
const bench = { equipment: "barbell", primaryMuscles: ["chest"] } as Exercise;
const dumbbell = { equipment: "dumbbell", primaryMuscles: ["chest"] } as Exercise;

/** `rpe` is on the last set. */
const session = (kg: number | null | number[], reps: number[], rpe: number | null = null, weeks = 1): Session => ({
  startedAt: ago(weeks),
  sets: reps.map((r, i) => ({ id: String(i), setType: "normal", weightKg: Array.isArray(kg) ? kg[i]! : kg, reps: r, rpe: i === reps.length - 1 ? rpe : null }) as WorkoutSet),
});
const planned = (over: Partial<TargetSet> = {}): TargetSet => ({ setType: "normal", reps: 5, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null, ...over });
const plan = (n: number, over: Partial<TargetSet> = {}) => Array.from({ length: n }, () => planned(over));
const step = (sessions: Session[], p: TargetSet[], exercise: Exercise = bench, tracking: TrackingType = "weight_reps") => {
  const s = nextStep(sessions, p, exercise, tracking);
  return s && [s.kind, stepText(s), s.change];
};

describe("next step", () => {
  const range = plan(3, { reps: 8, repsMax: 12 });

  it("raises a plan without a range after one extra rep, or when it was easy", () => {
    expect(step([session(80, [5, 5, 5])], plan(3))).toEqual(["reps", "80 kg × 5, 5, 6", "+1 rep"]);
    expect(step([session(80, [5, 5, 6])], plan(3))).toEqual(["up", "82.5 kg × 5", "+2.5 kg"]);
    expect(step([session(80, [5, 5, 5], 8)], plan(3))).toEqual(["up", "82.5 kg × 5", "+2.5 kg"]);
  });

  it("works up through a rep range", () => {
    expect(step([session(60, [10, 9, 8])], range)).toEqual(["reps", "60 kg × 11, 10, 9", "+3 reps"]);
    expect(step([session(60, [12, 12, 12])], range)).toEqual(["up", "62.5 kg × 8", "+2.5 kg"]);
  });

  it("repeats a session at RPE 9 once, then moves on", () => {
    expect(step([session(60, [12, 12, 12], 9)], range)).toEqual(["same", "60 kg × 12", null]);
    expect(step([session(60, [12, 12, 12], 9), session(60, [12, 12, 12], 9)], range)?.[0]).toBe("up");
  });

  it("keeps the weight after a short set, and goes lighter after two such sessions", () => {
    expect(step([session(80, [5, 5, 4])], plan(3))).toEqual(["same", "80 kg × 5", null]);
    expect(step([session(80, [5, 5, 4]), session(80, [5, 4, 4])], plan(3))).toEqual(["lighter", "72.5 kg × 5", "−7.5 kg"]);
  });

  it("doesn't count a set done with less weight", () => {
    expect(step([session([80, 80, 70], [5, 5, 8])], plan(3))).toEqual(["same", "80 kg × 5", null]);
  });

  it("earns a big jump with extra reps", () => {
    expect(step([session(8, [12, 12, 12], 7)], range, dumbbell)).toEqual(["reps", "8 kg × 13", "+3 reps"]);
    expect(step([session(8, [14, 14, 14])], range, dumbbell)).toEqual(["up", "10 kg × 8", "+2 kg"]);
  });

  it("uses 5 kg steps only for barbell leg lifts from 100 kg", () => {
    expect([weightStep(squat, 97.5), weightStep(squat, 100), weightStep(bench, 120), weightStep(dumbbell, 30)]).toEqual([2.5, 5, 2.5, 2]);
  });

  it("adds a rep to body weight sets and seconds to timed ones", () => {
    expect(step([session(null, [9, 8, 8])], plan(3, { reps: 8 }), bench, "reps_only")).toEqual(["reps", "9, 8, 9 reps", "+1 rep"]);
    const plank = { ...session(null, [0, 0]), sets: [60, 65].map((durationSeconds) => ({ durationSeconds }) as WorkoutSet) };
    expect(step([plank], plan(2, { reps: null, durationSeconds: 60 }), bench, "duration")).toEqual(["reps", "1:05", "+5 s"]);
  });

  it("suggests nothing without a session, planned reps, or one weight for all sets", () => {
    expect(step([], plan(3))).toBeNull();
    expect(step([session(80, [5, 5, 5])], plan(3, { reps: null }))).toBeNull();
    expect(step([session([60, 80], [8, 5])], [planned({ reps: 8, weightKg: 60 }), planned({ weightKg: 80 })])).toBeNull();
    expect(step([session(80, [5, 8])], [planned(), planned({ setType: "dropset" })])).toBeNull();
  });

  it("fills in the goal set by set and leaves warm-ups alone", () => {
    const s = nextStep([session(80, [5, 5, 5])], plan(3), bench, "weight_reps")!;
    const sets = [{ setType: "warmup" }, { setType: "normal" }, { setType: "normal" }, { setType: "normal" }] as WorkoutSet[];
    const filled = fillFrom(s, sets, [{ setType: "warmup", weightKg: 40, reps: 8 } as WorkoutSet]);
    expect(filled.map((x) => [x?.weightKg, x?.reps])).toEqual([[40, 8], [80, 5], [80, 5], [80, 6]]);
  });
});

describe("goals", () => {
  const goal = (over: Partial<Goal> = {}): Goal => ({ pace: "steady", kg: 110, startKg: 100, startedAt: ago(0), ...over });
  const follow = (history: Session[], g: Goal | null, now = NOW, e = bench) => followGoal(nextStep(history.slice(0, 3), plan(3), e, "weight_reps")!, g, history, now);

  it("allows the first raise at once, and the next when the plan has caught up", () => {
    expect(follow([session(100, [5, 5, 6])], goal())).toMatchObject({ kind: "up", weightKg: 102.5 });
    expect(follow([session(102.5, [5, 5, 6])], goal({ startedAt: ago(4) }))).toMatchObject({ kind: "same", weightKg: 102.5, change: null });
    expect(follow([session(102.5, [5, 5, 6])], goal({ startedAt: ago(14) }))).toMatchObject({ kind: "up", weightKg: 105 });
  });

  it("never passes the goal, and stays there", () => {
    expect(follow([session(109, [5, 5, 6])], goal({ startedAt: ago(60) }))).toMatchObject({ kind: "up", weightKg: 110, change: "+1 kg" });
    expect(follow([session(110, [5, 5, 6])], goal({ startedAt: ago(60) }))).toMatchObject({ kind: "same", weightKg: 110 });
  });

  it("keeps the level", () => {
    expect(follow([session(100, [5, 5, 6])], goal({ pace: "keep", kg: 100 }))).toMatchObject({ kind: "same", weightKg: 100 });
  });

  it("goes back to a weight already lifted without waiting", () => {
    expect(follow([session(100, [5, 5, 6]), session(102.5, [5, 4, 4], null, 3)], goal({ startKg: 100, startedAt: ago(1) }))).toMatchObject({ kind: "up", weightKg: 102.5 });
    expect(follow([session(97.5, [5, 5, 6]), session(100, [5, 4, 4], null, 3), session(90, [5, 5, 5], null, 8)], null)).toMatchObject({ kind: "up", weightKg: 100 });
  });

  /** Always ready for more, training once a week. */
  const year = (g: Goal | null, startKg: number, e = bench) => {
    let history = [session(startKg, [5, 5, 6], null, 0)];
    for (let w = 1; w <= 52; w++) {
      const now = NOW + w * WEEK;
      const { weightKg } = follow(history.filter((s) => Date.parse(s.startedAt) >= now - WINDOW), g, now, e);
      history = [{ ...session(weightKg, [5, 5, 6]), startedAt: new Date(now).toISOString() }, ...history];
    }
    return history[0]!.sets[0]!.weightKg;
  };

  it("stays at its pace over a year, also without a goal", () => {
    expect(year(goal({ kg: 200 }), 100)).toBe(110);
    expect(year(goal({ kg: 200, pace: "faster" }), 100)).toBe(125);
    expect(year(null, 100)).toBe(110);
    expect(year(null, 140, squat)).toBe(150);
    // Light weights always get room for one step per half year.
    expect(year(null, 40)).toBe(45);
  });

  it("says when the goal is within reach", () => {
    expect(goalDate({ ...goal(), pace: "steady" }, 100, NOW).toISOString().slice(0, 7)).toBe("2027-12");
    // Behind the plan: counted from today.
    expect(goalDate({ ...goal({ startedAt: ago(52) }), pace: "steady" }, 100, NOW).getTime()).toBeGreaterThan(NOW + 51 * WEEK);
  });
});

describe("from the database", () => {
  const U = "u1";
  const BENCH = "00000000-0000-5000-8000-000000000002";
  let db: LiftlogDB;
  let t: number;
  const clock = () => new Date((t += 60_000));

  beforeEach(async () => {
    t = Date.now() - 2 * WEEK;
    db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    await db.open();
    await db.exercises.add({ ...bench, id: BENCH, name: "Bench", trackingType: "weight_reps" } as Exercise);
  });

  const draft: RoutineDraft = {
    name: "Push", notes: "", variantsEnabled: true, alternation: "per_session", heavyWeekParity: "even",
    exercises: [{ exerciseId: BENCH, notes: "", supersetGroup: null, heavy: { sets: 3, reps: 5, weightKg: 80 }, light: { sets: 3, reps: 10, weightKg: 60 } }],
  };
  async function train(id: string, kg: number, reps: number[]) {
    const w = await startRoutineWorkout(db, U, id, "heavy", clock);
    for (const [i, s] of (await listSets(db, (await listWorkoutExercises(db, w.id))[0]!.id)).entries()) {
      await updateSet(db, s.id, { weightKg: kg, reps: reps[i]! }, clock);
      await toggleSetComplete(db, s, undefined, clock);
    }
    await finishWorkout(db, w.id, clock);
  }

  it("suggests per day, light days at their share of the last heavy day", async () => {
    const id = await saveRoutine(db, U, draft, clock);
    const full = (await getRoutineFull(db, id))!;
    expect((await routineSteps(db, U, full, "heavy")).size).toBe(0);
    await train(id, 100, [5, 5, 6]);
    expect((await routineSteps(db, U, full, "heavy")).get(BENCH)).toMatchObject({ kind: "up", weightKg: 102.5, goal: null });
    const light = (await routineSteps(db, U, full, "light")).get(BENCH)!;
    expect(light).toMatchObject({ kind: "light", weightKg: 75, goals: [10, 10, 10] });
    expect(light.goal).toBeUndefined();
  });

  it("saves, changes and removes goals, one row per exercise", async () => {
    const id = await saveRoutine(db, U, draft, clock);
    await train(id, 100, [5, 5, 6]);
    const goal: Goal = { pace: "faster", kg: 120, startKg: 100, startedAt: clock().toISOString() };
    await saveGoals(db, U, new Map([[BENCH, goal]]));
    await saveGoals(db, U, new Map([[BENCH, { ...goal, kg: 125 }]]));
    expect(await db.exerciseGoals.count()).toBe(1);
    expect((await goalSteps(db, U)).get(BENCH)?.goal).toMatchObject({ kg: 125, pace: "faster" });
    expect((await exerciseGoals(db, "someone else")).size).toBe(0);
    await saveGoals(db, U, new Map([[BENCH, null]]));
    expect((await exerciseGoals(db, U)).size).toBe(0);
    expect((await db.exerciseGoals.toArray())[0]).toMatchObject({ deletedAt: expect.any(String), _dirty: 1 });
  });

  it("remembers a goal that was reached when it is changed or removed (#211)", async () => {
    const id = await saveRoutine(db, U, draft, clock);
    const goal: Goal = { pace: "faster", kg: 105, startKg: 100, startedAt: clock().toISOString() };
    await saveGoals(db, U, new Map([[BENCH, goal]]));
    await train(id, 100, [5, 5, 5]);
    expect((await workoutFacts(db, U))[0]!.goalsReached).toEqual([]);
    await train(id, 105, [5, 5, 5]);
    const reached = (await workoutFacts(db, U))[0]!;
    expect(reached.goalsReached).toEqual([BENCH]);

    await saveGoals(db, U, new Map([[BENCH, { ...goal, kg: 140 }]]));
    expect((await exerciseGoals(db, U)).get(BENCH)).toMatchObject({ kg: 140, reachedAt: reached.workout.finishedAt });
    expect((await workoutFacts(db, U)).map((f) => f.goalsReached)).toEqual([[BENCH], []]);
    await saveGoals(db, U, new Map([[BENCH, null]]));
    expect((await workoutFacts(db, U)).map((f) => f.goalsReached)).toEqual([[BENCH], []]);
  });

  it("does not mark a goal that was never reached, or one to keep the level", async () => {
    const id = await saveRoutine(db, U, draft, clock);
    const goal: Goal = { pace: "faster", kg: 120, startKg: 100, startedAt: clock().toISOString() };
    await saveGoals(db, U, new Map([[BENCH, goal]]));
    await train(id, 100, [5, 5, 5]);
    await saveGoals(db, U, new Map([[BENCH, { ...goal, pace: "keep", kg: 100 }]]));
    await train(id, 100, [5, 5, 5]);
    await saveGoals(db, U, new Map([[BENCH, null]]));
    expect((await db.exerciseGoals.toArray()).map((g) => g.reachedAt)).toEqual([null]);
    expect((await workoutFacts(db, U)).flatMap((f) => f.goalsReached)).toEqual([]);
  });

  it("shows a changed goal right away in a live query", async () => {
    const id = await saveRoutine(db, U, draft, clock);
    await train(id, 100, [5, 5, 6]);
    const w = await startRoutineWorkout(db, U, id, "heavy", clock);
    const kinds: (string | undefined)[] = [];
    const sub = liveQuery(() => workoutSteps(db, w)).subscribe((m) => kinds.push(m.get(BENCH)?.kind));
    await expect.poll(() => kinds).toEqual(["up"]);
    await saveGoals(db, U, new Map([[BENCH, { pace: "keep", kg: 100, startKg: 100, startedAt: clock().toISOString() }]]));
    await expect.poll(() => kinds.at(-1)).toBe("same");
    sub.unsubscribe();
  });
});

describe("where the weights are few", () => {
  const plan = Array.from({ length: 2 }, () => ({ setType: "normal" as const, reps: 8, repsMax: 10, weightKg: null, durationSeconds: null, distanceM: null }));
  const curl = { equipment: "dumbbell", primaryMuscles: ["biceps"] } as Exercise;
  const did = (kg: number, reps: number) => [{ startedAt: "2026-12-20T10:00:00.000Z", sets: [0, 1].map(() => ({ setType: "normal", weightKg: kg, reps, rpe: null }) as WorkoutSet) }];
  it("goes to the next weight there is, after enough reps", () => {
    expect(nextStep(did(10, 10), plan, curl, "weight_reps", [10, 16])).toMatchObject({ kind: "reps", weightKg: 10 });
    expect(nextStep(did(10, 20), plan, curl, "weight_reps", [10, 16])).toMatchObject({ kind: "up", weightKg: 16 });
  });
  it("adds a rep at the heaviest", () => {
    expect(nextStep(did(16, 10), plan, curl, "weight_reps", [10, 16])).toMatchObject({ kind: "reps", weightKg: 16, change: "+1 rep", goals: [11, 11] });
  });
});
