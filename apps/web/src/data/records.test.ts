import "fake-indexeddb/auto";
import type { Exercise, TrackingType, WorkoutSet } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { computeAchievements } from "./achievements";
import { LiftlogDB } from "./db";
import { workoutFacts } from "./profile-stats";
import { bestsFrom, exerciseRecord, mergeRecords, recordLabels, recordsBySet, recordText } from "./records";
import { exerciseBests, rewardsFor, workoutRewards } from "./rewards";
import { buildSummary } from "./social";
import { setTracking } from "./tracking";
import { summarizeWeek, weekStartBefore } from "./week-summary";
import { addExercises, addSet, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet, type SetPatch } from "./workouts";

const set = (p: Partial<WorkoutSet>): WorkoutSet => ({
  id: crypto.randomUUID(), userId: "u", workoutExerciseId: "x", position: 0, setType: "normal",
  weightKg: null, reps: null, durationSeconds: null, distanceM: null, rpe: null,
  completedAt: "2026-01-01T00:00:00Z", createdAt: "", updatedAt: "", deletedAt: null, ...p,
});
const record = (before: Partial<WorkoutSet>, now: Partial<WorkoutSet>[], tracking: TrackingType) =>
  exerciseRecord("ex", now.map(set), tracking, bestsFrom([{ sets: [set(before)] }], tracking));
const text = (...args: Parameters<typeof record>) => {
  const r = record(...args);
  return r && Object.values(recordText(r));
};

describe("personal records", () => {
  it.each<[string, Parameters<typeof record>, [string, string] | null]>([
    ["heavier", [{ weightKg: 100, reps: 5 }, [{ weightKg: 110, reps: 3 }], "weight_reps"], ["110 kg × 3", "+10 kg"]],
    ["more reps at the same weight", [{ weightKg: 100, reps: 5 }, [{ weightKg: 100, reps: 8 }], "weight_reps"], ["100 kg × 8", "+10 kg est. 1RM"]],
    ["an estimate with one decimal", [{ weightKg: 20, reps: 20 }, [{ weightKg: 20, reps: 25 }], "weight_reps"], ["20 kg × 25", "+3.3 kg est. 1RM"]],
    ["only a bigger set", [{ weightKg: 100, reps: 1 }, [{ weightKg: 50, reps: 8 }], "weight_reps"], ["50 kg × 8", "+300 kg best set"]],
    ["reps", [{ reps: 10 }, [{ reps: 11 }], "reps_only"], ["11 reps", "+1 rep"]],
    ["time", [{ durationSeconds: 60 }, [{ durationSeconds: 90 }], "duration"], ["1:30", "+0:30"]],
    ["further carry", [{ weightKg: 40, distanceM: 20 }, [{ weightKg: 30, distanceM: 40 }], "weight_distance"], ["30 kg × 40 m", "+20 m"]],
    ["same as before", [{ weightKg: 100, reps: 5 }, [{ weightKg: 100, reps: 5 }], "weight_reps"], null],
    ["warm-up", [{ weightKg: 100, reps: 5 }, [{ weightKg: 120, reps: 5, setType: "warmup" }], "weight_reps"], null],
    ["cardio has no per-set best", [{ distanceM: 1000 }, [{ distanceM: 5000 }], "distance_duration"], null],
  ])("%s", (_name, args, expected) => {
    expect(text(...args)).toEqual(expected);
  });

  it("nothing to beat the first time", () => {
    expect(exerciseRecord("ex", [set({ weightKg: 100, reps: 5 })], "weight_reps", {})).toBeNull();
  });

  it("shows the top weight's set with the most reps", () => {
    expect(text({ weightKg: 100, reps: 5 }, [{ weightKg: 110, reps: 2 }, { weightKg: 110, reps: 4 }], "weight_reps")).toEqual(["110 kg × 4", "+10 kg"]);
  });

  it("marks each metric on the one set that made it", () => {
    const r = record({ weightKg: 50, reps: 10 }, [{ weightKg: 50, reps: 14 }, { weightKg: 55, reps: 10 }, { weightKg: 55, reps: 10 }], "weight_reps")!;
    const marks = [...recordsBySet([r])].map(([id, values]) => [r.values.find((v) => v.set.id === id)!.set.weightKg, recordLabels(values)]);
    expect(marks).toEqual([[50, ["Volume", "1RM"]], [55, ["Weight"]]]);
  });

  it.each<[TrackingType, Partial<WorkoutSet>, Partial<WorkoutSet>, string[]]>([
    ["weight_reps", { weightKg: 50, reps: 5 }, { weightKg: 60, reps: 6 }, ["Weight", "Volume", "1RM"]],
    ["reps_only", { reps: 5 }, { reps: 6 }, ["Reps"]],
    ["duration", { durationSeconds: 30 }, { durationSeconds: 40 }, ["Time"]],
    ["weight_distance", { weightKg: 20, distanceM: 20 }, { weightKg: 24, distanceM: 30 }, ["Weight", "Distance"]],
  ])("names the records of %s in a word each", (tracking, before, now, labels) => {
    expect(recordLabels(record(before, [now], tracking)!.values)).toEqual(labels);
  });

  it("merges a week: newest value, oldest previous, and keeps a heavier weight from an earlier day", () => {
    const mon = record({ weightKg: 100, reps: 5 }, [{ weightKg: 105, reps: 5 }], "weight_reps")!;
    const fri = record({ weightKg: 105, reps: 5 }, [{ weightKg: 105, reps: 7 }], "weight_reps")!;
    expect(recordText(mergeRecords(mon, fri))).toEqual({ set: "105 kg × 5", gain: "+5 kg" });
    const heavier = record({ weightKg: 105, reps: 5 }, [{ weightKg: 110, reps: 5 }], "weight_reps")!;
    expect(recordText(mergeRecords(mon, heavier))).toEqual({ set: "110 kg × 5", gain: "+10 kg" });
  });
});

describe("the same records everywhere", () => {
  const U = "u";
  const SQUAT = "00000000-0000-5000-8000-000000000001";
  const PLANK = "00000000-0000-5000-8000-000000000002";
  const DIP = "00000000-0000-5000-8000-000000000003";
  let db: LiftlogDB;
  let t: number;
  const clock = () => new Date((t += 1000));
  beforeEach(async () => {
    t = Date.parse("2026-12-14T17:00:00Z"); // Monday
    db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    await db.open();
    const exercise = (id: string, name: string, trackingType: TrackingType) => ({ id, name, trackingType, primaryMuscles: [], secondaryMuscles: [] }) as unknown as Exercise;
    await db.exercises.bulkPut([exercise(SQUAT, "Squat", "weight_reps"), exercise(PLANK, "Plank", "duration"), exercise(DIP, "Dip", "weight_reps")]);
  });

  /** Log a workout; returns the live badges and the finish summary's PRs, as seen just before finishing. */
  async function log(entries: [string, SetPatch[]][]) {
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, entries.map(([id]) => id), clock);
    let live = 0;
    for (const [i, we] of (await listWorkoutExercises(db, w.id)).entries()) {
      const patches = entries[i]![1];
      while ((await listSets(db, we.id)).length < patches.length) await addSet(db, we, clock);
      for (const [j, s] of (await listSets(db, we.id)).entries()) {
        await updateSet(db, s.id, patches[j]!, clock);
        await toggleSetComplete(db, (await db.workoutSets.get(s.id))!, undefined, clock);
      }
      const tracking: TrackingType = we.exerciseId === PLANK ? "duration" : we.exerciseId === DIP ? "reps_only" : "weight_reps";
      const bests = await exerciseBests(db, U, we.exerciseId, tracking);
      if ([...rewardsFor(await listSets(db, we.id), [], tracking, bests).values()].some((r) => r.kind === "pr")) live += 1;
    }
    const finish = (await workoutRewards(db, w)).prs;
    await finishWorkout(db, w.id, clock);
    return { live, finish };
  }

  it("live badge, finish summary, achievements, Your week and the Friday summary agree", async () => {
    await setTracking(db, U, DIP, "reps_only"); // "Log as" decides what counts
    await log([[SQUAT, [{ weightKg: 100, reps: 5 }]], [PLANK, [{ durationSeconds: 60 }]], [DIP, [{ reps: 10 }]]]);
    const second = await log([
      [SQUAT, [{ weightKg: 100, reps: 6 }, { weightKg: 102.5, reps: 6 }]], // two record sets, one PR
      [PLANK, [{ durationSeconds: 75 }]],
      [DIP, [{ reps: 12 }]],
    ]);
    expect(second.live).toBe(3);
    expect(second.finish).toEqual([
      { exercise: "Squat", label: "Est. 1RM · Best set · Heaviest" },
      { exercise: "Plank", label: "Longest" },
      { exercise: "Dip", label: "Most reps" },
    ]);

    const now = new Date(t);
    const facts = await workoutFacts(db, U);
    const achievements = computeAchievements(facts, 3);
    expect(achievements.find((a) => a.id === "records-10")!.value).toBe(3);
    const week = summarizeWeek(facts, achievements, 5, weekStartBefore(now, 0), now);
    expect(week.prs.map(recordText)).toEqual([
      { set: "102.5 kg × 6", gain: "+2.5 kg" },
      { set: "1:15", gain: "+0:15" },
      { set: "12 reps", gain: "+2 reps" },
    ]);
    const summary = await buildSummary(db, U, { weeklyGoal: 3, shareProfile: true, shareRecords: true }, now);
    expect(summary.week!.prs).toBe(3);
  });
});
