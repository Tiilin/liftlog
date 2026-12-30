import type { WorkoutSet } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { adjustment, DEFAULT_HEAVY, heavyFill, heavyPlanOf, heavySets, suggestHeavy } from "./heavy-plan";

const plan = DEFAULT_HEAVY[3];
const row = (p: Partial<WorkoutSet> = {}) => ({ setType: "normal", weightKg: null, reps: null, rpe: null, completedAt: null, ...p }) as WorkoutSet;
const rows = (top: Partial<WorkoutSet> = {}) => [...Array.from({ length: 4 }, () => row({ setType: "warmup" })), row(top), row(), row(), row()];
const kgs = (top: Partial<WorkoutSet>, kg: number | null = 100) => heavyFill(heavySets(plan), rows(top), kg, null).map((s) => s.weightKg);

describe("a heavy set and back-off sets", () => {
  it("reads its plan back from the sets", () => expect(heavyPlanOf(heavySets(plan))).toEqual(plan));
  it("lets every weight follow the heavy one, suggested or typed in", () => {
    expect(kgs({})).toEqual([40, 55, 70, 85, 100, 90, 90, 90]);
    expect(kgs({ weightKg: 120 })).toEqual([47.5, 65, 85, 102.5, 120, 107.5, 107.5, 107.5]);
    expect(kgs({}, null)).toEqual(Array(8).fill(null));
  });
  it("moves the back-off sets only when the effort was off by two reps or more, or reps were missed", () => {
    const by = (reps: number, left: number | null) => adjustment(plan, { weightKg: 100, reps, rpe: left === null ? null : 10 - left });
    expect([by(3, 2), by(3, 1), by(3, 3), by(3, null)]).toEqual([0, 0, 0, 0]);
    expect([by(3, 0), by(3, 4), by(2, 0), by(1, 0)]).toEqual([-4, 4, -12, -12]);
    expect(kgs({ weightKg: 100, reps: 2, rpe: 10, completedAt: "2026-12-30T10:00:00.000Z" }).slice(5)).toEqual([80, 80, 80]);
  });
  it("goes up when last time went as planned, and stays or drops when it was harder", () => {
    const next = (left: number) => suggestHeavy(plan, { last: { weightKg: 100, reps: 3, rpe: 10 - left }, best: 110, step: 2.5, weights: null })!.kg;
    expect([next(2), next(1), next(0)]).toEqual([102.5, 100, 95]);
    expect(suggestHeavy(plan, { last: null, best: null, step: 2.5, weights: null })).toBeNull();
    expect(suggestHeavy(plan, { last: null, best: 140, step: 2.5, weights: null })!.kg).toBe(120);
  });
});
