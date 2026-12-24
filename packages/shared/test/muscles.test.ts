import { describe, expect, it } from "vitest";
import { BODY_PART_OF, BODY_PARTS, bodyPartSets, MUSCLE_GROUPS } from "../src";

const bench = { name: "Bench press", primaryMuscles: ["chest"], secondaryMuscles: ["shoulders", "triceps"], sets: 3 };
const lunge = { name: "Lunge", primaryMuscles: ["quadriceps"], secondaryMuscles: ["calves", "glutes", "hamstrings"], sets: 4 };

describe("bodyPartSets", () => {
  it("every muscle belongs to a body part", () => {
    for (const m of MUSCLE_GROUPS) expect(BODY_PARTS, m).toContain(BODY_PART_OF[m]);
  });

  it("counts secondary muscles as half a set", () => {
    const s = bodyPartSets([bench]);
    expect(s.chest).toMatchObject({ primary: 3, secondary: 0, total: 3 });
    expect(s.shoulders).toMatchObject({ primary: 0, secondary: 1.5, total: 1.5 });
    expect(s.arms).toMatchObject({ total: 1.5, muscles: [{ muscle: "triceps", sets: 1.5 }], exercises: [{ name: "Bench press", sets: 1.5 }] });
    expect(s.legs).toEqual({ primary: 0, secondary: 0, total: 0, muscles: [], exercises: [] });
  });

  it("counts a set once per body part, as primary when any of its muscles there is", () => {
    const { legs } = bodyPartSets([lunge, { ...lunge, name: "Run", category: "cardio" }]);
    expect(legs).toMatchObject({ primary: 4, secondary: 0, total: 4 });
    expect(legs.muscles).toEqual([
      { muscle: "quadriceps", sets: 4 },
      { muscle: "calves", sets: 2 },
      { muscle: "glutes", sets: 2 },
      { muscle: "hamstrings", sets: 2 },
    ]);
  });

  it("adds up an exercise that comes back, largest first", () => {
    const pushdown = { name: "Pushdown", primaryMuscles: ["triceps"], secondaryMuscles: [], sets: 2 };
    expect(bodyPartSets([bench, pushdown, bench]).arms.exercises).toEqual([
      { name: "Bench press", sets: 3 },
      { name: "Pushdown", sets: 2 },
    ]);
  });

  it("ignores unknown muscles, repeats and exercises without sets", () => {
    const s = bodyPartSets([
      { name: "Odd", primaryMuscles: ["tail", "chest", "chest"], secondaryMuscles: ["chest"], sets: 1 },
      { ...lunge, sets: 0 },
    ]);
    expect(s.chest).toMatchObject({ total: 1, muscles: [{ muscle: "chest", sets: 1 }] });
    expect(s.legs.total).toBe(0);
  });
});
