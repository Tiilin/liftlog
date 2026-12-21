import { MUSCLE_GROUPS } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { MUSCLE_SHAPES } from "../muscle-art";
import { makeExercise } from "../test-fixtures";
import { trainedMuscles } from "./muscles";

const set = (p: { setType?: "normal" | "warmup"; done?: boolean } = {}) => ({
  setType: p.setType ?? "normal", weightKg: 50, reps: 5, completedAt: p.done === false ? null : "2026-12-21T10:00:00.000Z",
});
const bench = makeExercise({ name: "Bench", primaryMuscles: ["chest"], secondaryMuscles: ["triceps", "shoulders"] });
const pushdown = makeExercise({ name: "Pushdown", primaryMuscles: ["triceps"] });

describe("muscle map", () => {
  it("every muscle group has a shape on the figure", () => {
    for (const m of MUSCLE_GROUPS) {
      const shapes = [...(MUSCLE_SHAPES[m].front ?? []), ...(MUSCLE_SHAPES[m].back ?? [])];
      expect(shapes.length, m).toBeGreaterThan(0);
    }
  });

  it("a muscle that is primary in one exercise and secondary in another counts as primary", () => {
    expect(trainedMuscles([{ exercise: bench, sets: [set()] }, { exercise: pushdown, sets: [set()] }])).toEqual({
      primary: ["chest", "triceps"],
      secondary: ["shoulders"],
    });
  });

  it("needs a completed working set", () => {
    const none = { primary: [], secondary: [] };
    expect(trainedMuscles([{ exercise: bench, sets: [set({ setType: "warmup" }), set({ done: false })] }])).toEqual(none);
    expect(trainedMuscles([{ exercise: undefined, sets: [set()] }])).toEqual(none);
  });

  it("ignores muscle names it doesn't know", () => {
    const odd = makeExercise({ name: "Odd", primaryMuscles: ["tail", "neck"] });
    expect(trainedMuscles([{ exercise: odd, sets: [set()] }]).primary).toEqual(["neck"]);
  });
});
