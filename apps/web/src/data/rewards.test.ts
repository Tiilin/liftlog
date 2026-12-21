import "fake-indexeddb/auto";
import type { WorkoutSet } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { bestsFrom } from "./records";
import { beatsPrevious, exerciseBests, getFinishSummary, rewardsFor, saveFinishSummary, summaryLine, workoutRewards } from "./rewards";
import { saveRoutine, startRoutineWorkout } from "./routines";
import { addExercises, addSet, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const set = (p: Partial<WorkoutSet>): WorkoutSet => ({
  id: crypto.randomUUID(), userId: "u1", workoutExerciseId: "x", position: 0, setType: "normal",
  weightKg: null, reps: null, durationSeconds: null, distanceM: null, rpe: null,
  completedAt: "2026-01-01T00:00:00Z", createdAt: "", updatedAt: "", deletedAt: null, ...p,
});

describe("beatsPrevious", () => {
  const prev = set({ weightKg: 100, reps: 5 });

  it("weight_reps: more weight at the same or more reps", () => {
    expect(beatsPrevious(set({ weightKg: 102.5, reps: 5 }), prev, "weight_reps")).toBe("+2.5 kg");
    expect(beatsPrevious(set({ weightKg: 102.5, reps: 6 }), prev, "weight_reps")).toBe("+2.5 kg · +1 rep");
  });

  it("weight_reps: more reps at the same or more weight", () => {
    expect(beatsPrevious(set({ weightKg: 100, reps: 7 }), prev, "weight_reps")).toBe("+2 reps");
  });

  it("weight_reps: no reward for equal, lowered or traded-off values", () => {
    expect(beatsPrevious(set({ weightKg: 100, reps: 5 }), prev, "weight_reps")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 95, reps: 5 }), prev, "weight_reps")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 105, reps: 4 }), prev, "weight_reps")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 90, reps: 8 }), prev, "weight_reps")).toBeNull();
  });

  it("weight_reps: bodyweight sets without weight compare reps", () => {
    expect(beatsPrevious(set({ reps: 12 }), set({ reps: 10 }), "weight_reps")).toBe("+2 reps");
  });

  it("no reward without previous, for warm-ups, or for an uncompleted set", () => {
    expect(beatsPrevious(set({ weightKg: 200, reps: 5 }), undefined, "weight_reps")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 200, reps: 5, setType: "warmup" }), prev, "weight_reps")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 200, reps: 5 }), set({ weightKg: 40, reps: 5, setType: "warmup" }), "weight_reps")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 200, reps: 5, completedAt: null }), prev, "weight_reps")).toBeNull();
  });

  it("reps_only: more reps", () => {
    expect(beatsPrevious(set({ reps: 11 }), set({ reps: 10 }), "reps_only")).toBe("+1 rep");
    expect(beatsPrevious(set({ reps: 10 }), set({ reps: 10 }), "reps_only")).toBeNull();
  });

  it("duration: longer time", () => {
    expect(beatsPrevious(set({ durationSeconds: 75 }), set({ durationSeconds: 60 }), "duration")).toBe("+0:15");
    expect(beatsPrevious(set({ durationSeconds: 50 }), set({ durationSeconds: 60 }), "duration")).toBeNull();
  });

  it("distance_duration: longer distance, or the same distance faster", () => {
    const p = set({ distanceM: 2000, durationSeconds: 480 });
    expect(beatsPrevious(set({ distanceM: 2500, durationSeconds: 600 }), p, "distance_duration")).toBe("+0.5 km");
    expect(beatsPrevious(set({ distanceM: 2000, durationSeconds: 460 }), p, "distance_duration")).toBe("−0:20");
    expect(beatsPrevious(set({ distanceM: 2000, durationSeconds: 500 }), p, "distance_duration")).toBeNull();
    expect(beatsPrevious(set({ distanceM: 1500, durationSeconds: 300 }), p, "distance_duration")).toBeNull();
  });

  it("weight_distance: heavier over the same distance, or further with the same load", () => {
    const p = set({ weightKg: 60, distanceM: 20 });
    expect(beatsPrevious(set({ weightKg: 70, distanceM: 20 }), p, "weight_distance")).toBe("+10 kg");
    expect(beatsPrevious(set({ weightKg: 60, distanceM: 30 }), p, "weight_distance")).toBe("+10 m");
    expect(beatsPrevious(set({ weightKg: 62.5, distanceM: 25 }), p, "weight_distance")).toBe("+2.5 kg · +5 m");
    expect(beatsPrevious(set({ weightKg: 80, distanceM: 10 }), p, "weight_distance")).toBeNull();
    expect(beatsPrevious(set({ weightKg: 60, distanceM: 20 }), p, "weight_distance")).toBeNull();
  });
});

describe("rewardsFor", () => {
  const history = [{ sets: [set({ weightKg: 100, reps: 5 }), set({ weightKg: 60, reps: 10, setType: "warmup" })] }];
  const bests = bestsFrom(history, "weight_reps");

  it("bests use the history chart definitions and ignore warm-ups", () => {
    expect(bests).toEqual({ e1rm: 100 * (1 + 5 / 30), heaviest: 100, bestSetVolume: 500 });
  });

  it("a PR replaces the beat-last-time reward", () => {
    const s = set({ weightKg: 105, reps: 5 });
    const r = rewardsFor([s], [set({ weightKg: 100, reps: 5 })], "weight_reps", bests).get(s.id);
    expect(r).toEqual({ kind: "pr", metrics: ["e1rm", "heaviest", "bestSetVolume"], label: "Est. 1RM · Heaviest · Best set" });
  });

  it("beat last time without a PR", () => {
    const s = set({ weightKg: 80, reps: 6 });
    expect(rewardsFor([s], [set({ weightKg: 80, reps: 5 })], "weight_reps", bests).get(s.id)).toEqual({ kind: "beat", label: "+1 rep" });
  });

  it("a later set must also beat earlier sets in this workout to be a PR", () => {
    const a = set({ weightKg: 105, reps: 5, completedAt: "2026-01-02T10:00:00Z" });
    const b = set({ weightKg: 105, reps: 5, completedAt: "2026-01-02T10:05:00Z" });
    const c = set({ weightKg: 107.5, reps: 5, completedAt: "2026-01-02T10:10:00Z" });
    const r = rewardsFor([a, b, c], [], "weight_reps", bests);
    expect(r.get(a.id)?.kind).toBe("pr");
    expect(r.get(b.id)).toBeUndefined();
    expect(r.get(c.id)?.kind).toBe("pr");
  });

  it("no PR without history, for warm-ups, or for uncompleted sets", () => {
    const s = set({ weightKg: 200, reps: 5 });
    expect(rewardsFor([s], [], "weight_reps", {}).size).toBe(0);
    expect(rewardsFor([set({ weightKg: 200, reps: 5, setType: "warmup" })], [], "weight_reps", bests).size).toBe(0);
    expect(rewardsFor([set({ weightKg: 200, reps: 5, completedAt: null })], [], "weight_reps", bests).size).toBe(0);
  });

  it("other tracking types use their best-set metric", () => {
    const plank = bestsFrom([{ sets: [set({ durationSeconds: 60 })] }], "duration");
    expect(plank).toEqual({ longest: 60 });
    const s = set({ durationSeconds: 90 });
    expect(rewardsFor([s], [], "duration", plank).get(s.id)).toMatchObject({ kind: "pr", label: "Longest" });
    expect(bestsFrom([{ sets: [set({ distanceM: 2000, durationSeconds: 400 })] }], "distance_duration")).toEqual({});
    const carry = bestsFrom([{ sets: [set({ weightKg: 60, distanceM: 20 }), set({ weightKg: 40, distanceM: 40 })] }], "weight_distance");
    expect(carry).toEqual({ heaviestCarry: 60, longestCarry: 40 });
    const c = set({ weightKg: 70, distanceM: 20 });
    expect(rewardsFor([c], [], "weight_distance", carry).get(c.id)).toMatchObject({ kind: "pr", label: "Heaviest" });
  });
});

describe("summaryLine", () => {
  it("counts beat sets and PRs", () => {
    const r = { exercise: "Squat", label: "x" };
    expect(summaryLine({ beat: [r, r, r, r], prs: [r] })).toBe("4 sets beat last time · 1 new PR");
    expect(summaryLine({ beat: [r], prs: [] })).toBe("1 set beat last time");
    expect(summaryLine({ beat: [], prs: [r, r] })).toBe("2 new PRs");
    expect(summaryLine({ beat: [], prs: [] })).toBeNull();
  });
});

describe("with Dexie", () => {
  const U = "u1";
  const SQUAT = "00000000-0000-5000-8000-000000000001";
  let db: LiftlogDB;
  let t = Date.parse("2026-11-01T10:00:00Z");
  const clock = () => new Date((t += 60_000));

  beforeEach(async () => {
    db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    await db.open();
  });

  async function log(sets: [number, number][], variant: "heavy" | "light" | null = null, finish = true) {
    const w = await startWorkout(db, U, clock);
    if (variant) await db.workouts.update(w.id, { variant });
    await addExercises(db, w, [SQUAT], clock);
    const [we] = await listWorkoutExercises(db, w.id);
    while ((await listSets(db, we!.id)).length < sets.length) await addSet(db, we!, clock);
    const rows = await listSets(db, we!.id);
    for (const [i, [kg, reps]] of sets.entries()) {
      await updateSet(db, rows[i]!.id, { weightKg: kg, reps }, clock);
      await toggleSetComplete(db, rows[i]!, undefined, clock);
    }
    if (finish) await finishWorkout(db, w.id, clock);
    return (await db.workouts.get(w.id))!;
  }

  it("bests come from all finished workouts, heavy and light", async () => {
    await log([[100, 5]], "heavy");
    await log([[80, 12]], "light");
    expect(await exerciseBests(db, U, SQUAT, "weight_reps")).toEqual({ e1rm: 100 * (1 + 5 / 30), heaviest: 100, bestSetVolume: 960 });
  });

  it("summarises a workout before it is finished, and keeps the summary locally", async () => {
    await log([[100, 5], [90, 5]]);
    const w = await log([[110, 5], [92.5, 5]], null, false);
    const summary = await workoutRewards(db, w);
    expect(summaryLine(summary)).toBe("1 set beat last time · 1 new PR");
    expect(summary.beat).toEqual([{ exercise: "Exercise", label: "+2.5 kg" }]);
    await saveFinishSummary(db, w.id, summary);
    expect((await getFinishSummary(db))?.workoutId).toBe(w.id);
    await saveFinishSummary(db, w.id, { beat: [], prs: [] });
    expect(await getFinishSummary(db)).toBeNull();
    // A workout heavy enough for a "total lifted" badge keeps the summary even without PRs.
    await saveFinishSummary(db, w.id, { beat: [], prs: [] }, 1_200);
    expect((await getFinishSummary(db))?.volumeKg).toBe(1_200);
    await saveFinishSummary(db, w.id, { beat: [], prs: [] }, 400);
    expect(await getFinishSummary(db)).toBeNull();
  });

  it("a light session is compared with the last light session, not the heavy one", async () => {
    const id = await saveRoutine(db, U, {
      name: "Legs", notes: "", variantsEnabled: true, alternation: "per_session", heavyWeekParity: "even",
      exercises: [{ exerciseId: SQUAT, notes: "", supersetGroup: null, heavy: { sets: 1, reps: 5, weightKg: 100 }, light: { sets: 1, reps: 10, weightKg: 75 } }],
    }, clock);
    const complete = async (workoutId: string, kg: number, reps: number, finish = true) => {
      const [we] = await listWorkoutExercises(db, workoutId);
      const [s] = await listSets(db, we!.id);
      await updateSet(db, s!.id, { weightKg: kg, reps }, clock);
      await toggleSetComplete(db, s!, undefined, clock);
      if (finish) await finishWorkout(db, workoutId, clock);
    };
    await complete((await startRoutineWorkout(db, U, id, "heavy", clock)).id, 100, 8);
    await complete((await startRoutineWorkout(db, U, id, "light", clock)).id, 75, 10);
    // 77.5 × 10 is below the heavy session but beats the last light one.
    const light = await startRoutineWorkout(db, U, id, "light", clock);
    await complete(light.id, 77.5, 10, false);
    const summary = await workoutRewards(db, light);
    expect(summary).toEqual({ beat: [{ exercise: "Exercise", label: "+2.5 kg" }], prs: [] });
  });
});
