import type { Exercise, Workout, WorkoutSet } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import type { AchievementState } from "./achievements";
import type { WorkoutFacts } from "./profile-stats";
import { exerciseRecord, recordText } from "./records";
import { summarizeWeek, weekStartBefore, type WeekSummary } from "./week-summary";

const SQUAT = "squat";
const BENCH = "bench";
const set = (weightKg: number, reps: number) => ({ id: "s", setType: "normal", weightKg, reps, durationSeconds: null, distanceM: null, rpe: null, completedAt: "2026-12-01T00:00:00.000Z", deletedAt: null }) as unknown as WorkoutSet;
let n = 0;
/** Sets as `[kg, reps]` per exercise; `records` maps an exercise to the heaviest weight it beat. */
function fact(startedAt: string, best: Record<string, [number, number]>, beat: Record<string, number> = {}, extra: Partial<WorkoutFacts> = {}): WorkoutFacts {
  const id = `w${++n}`;
  return {
    workout: { id, startedAt, finishedAt: startedAt, routineId: null, variant: null } as unknown as Workout,
    durationMin: 60,
    volumeKg: 1000,
    reps: 30,
    muscleSets: { quadriceps: 5, chest: 3 },
    exerciseSets: [{ exercise: { name: "Barbell Squat", primaryMuscles: ["quadriceps"], secondaryMuscles: ["glutes", "lower back"] } as unknown as Exercise, sets: 5 }],
    exerciseIds: Object.keys(best),
    bestKgByExercise: Object.fromEntries(Object.entries(best).map(([k, [kg]]) => [k, kg])),
    bestRepsByExercise: Object.fromEntries(Object.entries(best).map(([k, [, reps]]) => [k, reps])),
    records: Object.entries(beat).map(([id, previousKg]) => exerciseRecord(id, [set(...best[id]!)], "weight_reps", { heaviest: previousKg })!),
    ...extra,
  };
}

const NOW = new Date(2026, 11, 18, 17, 30); // Friday 18 Dec 2026, local time
const THIS_WEEK = weekStartBefore(NOW, 0);
const LAST_WEEK = weekStartBefore(NOW, 1);
const at = (day: number, hour = 18) => new Date(2026, 11, day, hour).toISOString();
const badge = (id: string, unlockedAt: string | null) => ({ id, icon: "star", tier: "gold", title: id, description: "", group: "workouts", unlockedAt, value: 1 }) as AchievementState;

const lines = (w: WeekSummary) => w.prs.map((r) => [r.exerciseId, recordText(r).set, recordText(r).gain]);

/** Words that would shame, guilt or compare. None of the copy may contain them. */
const SHAME = /miss|didn'?t|did not|broke|break|lost|lose|behind|fail|lazy|skip|only|friends|than|should/i;

describe("your week", () => {
  const history = [
    fact(at(7), { [SQUAT]: [100, 5], [BENCH]: [80, 5] }),
    fact(at(9), { [SQUAT]: [100, 5] }),
    fact(at(11), { [SQUAT]: [105, 3] }, { [SQUAT]: 100 }), // last week's PR
    fact(at(14), { [SQUAT]: [107.5, 3], [BENCH]: [80, 6] }, { [SQUAT]: 105 }),
    fact(at(16), { [SQUAT]: [110, 2], [BENCH]: [82.5, 4] }, { [SQUAT]: 107.5, [BENCH]: 80 }),
    fact(at(17), { [SQUAT]: [100, 8] }),
  ];

  it("sums this week and lists its PRs, best per exercise with the whole week's gain", () => {
    const w = summarizeWeek(history, [], 3, THIS_WEEK, NOW);
    expect(w.workouts.map((f) => f.workout.startedAt)).toEqual([at(14), at(16), at(17)]);
    expect([w.minutes, w.volumeKg, w.reps]).toEqual([180, 3000, 90]);
    expect(lines(w)).toEqual([
      [SQUAT, "110 kg × 2", "+5 kg"],
      [BENCH, "82.5 kg × 4", "+2.5 kg"],
    ]);
    expect(w.isCurrent).toBe(true);
    expect(w.bodyParts.map((p) => [p.part, p.total])).toEqual([["legs", 15], ["back", 7.5]]);
    expect(w.trainedDays).toEqual([true, false, true, true, false, false, false]);
  });

  it("celebrates a met goal and the streak behind it", () => {
    const w = summarizeWeek(history, [], 3, THIS_WEEK, NOW);
    expect(w).toMatchObject({ goalMet: true, streak: 2, headline: "3 workouts this week", subline: "Weekly goal reached – 2 weeks in a row" });
  });

  it("an unmet goal is never mentioned: the subline is about what was done", () => {
    const w = summarizeWeek(history, [], 5, THIS_WEEK, NOW);
    expect(w).toMatchObject({ goalMet: false, streak: 0, subline: null });
    const plain = summarizeWeek([fact(at(15), { [SQUAT]: [60, 5] })], [], 3, THIS_WEEK, NOW);
    expect(plain.subline).toBe("Every session counts. Nice work!");
  });

  it("an empty week gets a warm message", () => {
    const current = summarizeWeek(history.slice(0, 3), [], 3, THIS_WEEK, NOW);
    expect(current).toMatchObject({ headline: "A fresh week ahead" });
    const past = summarizeWeek(history, [], 3, weekStartBefore(NOW, 3), NOW);
    expect(past).toMatchObject({ isCurrent: false, headline: "A rest week", subline: "Rest is part of training too." });
  });

  it("looks at earlier weeks without counting later workouts", () => {
    const w = summarizeWeek(history, [badge("early", at(9)), badge("late", at(16)), badge("locked", null)], 3, LAST_WEEK, NOW);
    expect(w.workouts).toHaveLength(3);
    expect(lines(w)).toEqual([[SQUAT, "105 kg × 3", "+5 kg"]]);
    expect(w.badges.map((b) => b.id)).toEqual(["early"]);
    expect(w.headline).toBe("3 workouts that week");
  });

  it("never uses shaming words", () => {
    for (const goal of [1, 3, 7]) for (const offset of [0, 1, 2, 5]) {
      const w = summarizeWeek(history, [], goal, weekStartBefore(NOW, offset), NOW);
      expect(`${w.headline} ${w.subline ?? ""}`).not.toMatch(SHAME);
    }
  });
});
