import { sharedTreeSchema, type ProfileSummary } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import type { WorkoutFacts } from "./profile-stats";
import { friendTrees, ringWidth, sharedTrees, treeYears, trunkOf } from "./tree-rings";
import { ringAt, ringEdges } from "../tree/TreeSlice";

const fact = (at: Date, over: Partial<WorkoutFacts> = {}, variant: "heavy" | "light" | null = null): WorkoutFacts => {
  const iso = at.toISOString();
  return {
    workout: { id: iso, userId: "u", routineId: null, variant, startedAt: iso, finishedAt: iso, notes: null, createdAt: iso, updatedAt: iso, deletedAt: null },
    durationMin: 60, volumeKg: 1000, reps: 50, muscleSets: {}, exerciseSets: [], exerciseIds: [], bestKgByExercise: {}, bestRepsByExercise: {}, records: [],
    ...over,
  };
};
const now = new Date(2026, 11, 18, 12); // Friday, week 51 of 53

describe("tree rings", () => {
  it("starts with this week when nothing is logged", () => {
    const [tree, ...rest] = treeYears([], now);
    expect(rest).toEqual([]);
    expect(tree).toMatchObject({ year: 2026, weeks: 53, current: true });
    expect(tree!.rings.map((r) => r.workouts)).toEqual([0]);
  });

  it("has a ring for every week since the first workout, also the ones without training", () => {
    const [tree] = treeYears([fact(new Date(2026, 11, 15)), fact(new Date(2026, 11, 16)), fact(new Date(2026, 10, 30))], now);
    expect(tree!.rings.map((r) => r.workouts)).toEqual([1, 0, 2]);
    expect(tree!.rings[2]).toMatchObject({ minutes: 120, volumeKg: 2000 });
  });

  it("starts a new tree every year, by week number", () => {
    // Thu 1 Jan 2026 is in week 1 of 2026, with the Monday still in December.
    const years = treeYears([fact(new Date(2025, 11, 28)), fact(new Date(2025, 11, 30))], now);
    expect(years.map((y) => [y.year, y.weeks, y.rings.length, y.current])).toEqual([[2025, 52, 1, false], [2026, 53, 51, true]]);
    expect(years[1]!.rings[0]!.workouts).toBe(1);
  });

  it("has room for the weeks left, counted from when someone started", () => {
    const trunk = (first: Date, at: Date) => trunkOf(treeYears([fact(first)], at).at(-1)!);
    expect(trunk(new Date(2026, 0, 2), new Date(2026, 0, 14, 12))).toEqual({ weeks: 53, left: 51 });
    // Started in week 23 and it is week 51: this one and two more to come.
    expect(trunk(new Date(2026, 5, 3), now)).toEqual({ weeks: 31, left: 3 });
    // Too few weeks to fill a trunk.
    expect(trunk(new Date(2026, 11, 8), now)).toEqual({ weeks: 26, left: 3 });
    expect(trunkOf(treeYears([fact(new Date(2025, 11, 9))], now)[0]!)).toEqual({ weeks: 26, left: 0 });
  });

  it("gives heavy days, other lifting and WODs woods of their own", () => {
    const day = new Date(2026, 11, 15);
    const wod = fact(day);
    wod.workout.wod = {} as never;
    expect(treeYears([fact(day, {}, "heavy"), fact(day, {}, "light"), fact(day, { exerciseSets: [{ exercise: { category: "strength" }, sets: 3 }] as never }), wod], now)[0]!.rings[0]!.woods).toEqual({ heavy: 1, light: 2, crossfit: 1 });
  });

  it("shares the number of workouts per kind and week, and friends see the same tree", () => {
    const facts = [fact(new Date(2025, 5, 3), {}, "heavy"), fact(new Date(2026, 11, 8), {}, "light"), fact(new Date(2026, 11, 15), {}, "heavy")];
    const trees = sharedTrees(facts, now);
    for (const t of trees) sharedTreeSchema.parse(t);
    expect(trees.at(-1)!.rings.slice(-2)).toEqual([{ light: 1 }, { heavy: 1 }]);
    const summary = { weekStart: "2026-12-14", trees } as ProfileSummary;
    const look = (ys: ReturnType<typeof treeYears>) => ys.map((y) => [y.year, y.weeks, y.current, y.rings.map((r) => [r.start.getTime(), r.workouts, r.woods])]);
    expect(look(friendTrees(summary, now))).toEqual(look(treeYears(facts, now)));
  });

  it("goes on with thin rings for a friend who hasn't opened the app for a while", () => {
    const summary = { weekStart: "2026-12-14", trees: [{ year: 2026, rings: [{ running: 2 }] }] } as ProfileSummary;
    const years = friendTrees(summary, new Date(2027, 0, 6, 12));
    expect(years.map((y) => [y.year, y.rings.map((r) => r.workouts)])).toEqual([[2026, [2, 0, 0]], [2027, [0]]]);
    expect(friendTrees({ weekStart: "2026-12-14" } as ProfileSummary, now)).toEqual([]);
  });
});

describe("drawing a tree", () => {
  const rings = (n: number, workouts = 3) => Array.from({ length: n }, () => ({ workouts, woods: { light: workouts } }));

  it("makes busier weeks wider, and a week off still leaves a ring", () => {
    expect(ringWidth(0)).toBeGreaterThan(0);
    expect(ringWidth(4)).toBeGreaterThan(ringWidth(2));
    const { heart, edges } = ringEdges([{ workouts: 1, woods: {} }, { workouts: 5, woods: {} }], 52);
    expect(edges[1]! - edges[0]!).toBeGreaterThan(edges[0]! - heart);
  });

  it("grows through the year to the same size, whether there was little or much training", () => {
    const size = (n: number, w: number) => ringEdges(rings(n, w), 52).edges.at(-1)!;
    expect(size(10, 3)).toBeLessThan(size(40, 3));
    expect(size(52, 1)).toBeCloseTo(size(52, 6));
  });

  it("finds the week under a finger", () => {
    const tree = rings(40);
    expect(ringAt(tree, 52, "u2026", 0.47, 0.53)).toBe(0);
    expect(ringAt(tree, 52, "u2026", 0.01, 0.01)).toBeNull();
    const out = [0.5, 0.6, 0.7].map((x) => ringAt(tree, 52, "u2026", x, 0.52)!);
    expect(out).toEqual([...out].sort((a, b) => a - b));
  });
});
