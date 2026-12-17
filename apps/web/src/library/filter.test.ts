import { describe, expect, it } from "vitest";
import { makeExercise } from "../test-fixtures";
import { EMPTY_FILTER, facets, filterExercises } from "./filter";

const list = [
  makeExercise({ name: "Barbell Bench Press - Medium Grip", primaryMuscles: ["chest"], equipment: "barbell" }),
  makeExercise({ name: "Bench Dips", primaryMuscles: ["triceps"], equipment: "body only" }),
  makeExercise({ name: "Dumbbell Bench Press", primaryMuscles: ["chest"], equipment: "dumbbell" }),
  makeExercise({ name: "Barbell Squat", primaryMuscles: ["quadriceps"], equipment: "barbell" }),
  makeExercise({ name: "Plank", primaryMuscles: ["abdominals"], equipment: null }),
];
const names = (r: { name: string }[]) => r.map((e) => e.name);

describe("filterExercises", () => {
  it("returns everything sorted when unfiltered", () => {
    expect(names(filterExercises(list, EMPTY_FILTER))).toEqual([
      "Barbell Bench Press - Medium Grip",
      "Barbell Squat",
      "Bench Dips",
      "Dumbbell Bench Press",
      "Plank",
    ]);
  });

  it("matches word prefixes and ranks name-prefix matches first", () => {
    expect(names(filterExercises(list, { ...EMPTY_FILTER, query: "bench" }))).toEqual([
      "Bench Dips",
      "Barbell Bench Press - Medium Grip",
      "Dumbbell Bench Press",
    ]);
    expect(names(filterExercises(list, { ...EMPTY_FILTER, query: "db bench" }))).toEqual(["Dumbbell Bench Press"]);
    expect(names(filterExercises(list, { ...EMPTY_FILTER, query: "dumb pre" }))).toEqual(["Dumbbell Bench Press"]);
  });

  it("is case and punctuation insensitive", () => {
    expect(names(filterExercises(list, { ...EMPTY_FILTER, query: "  BENCH-press " }))).toHaveLength(2);
  });

  it("filters by muscle and equipment, with missing equipment as 'other'", () => {
    expect(names(filterExercises(list, { ...EMPTY_FILTER, muscle: "chest", equipment: "barbell" }))).toEqual([
      "Barbell Bench Press - Medium Grip",
    ]);
    expect(names(filterExercises(list, { ...EMPTY_FILTER, equipment: "other" }))).toEqual(["Plank"]);
  });
});

describe("facets", () => {
  it("lists distinct sorted values", () => {
    const f = facets(list);
    expect(f.muscles).toEqual(["abdominals", "chest", "quadriceps", "triceps"]);
    expect(f.equipment).toEqual(["barbell", "body only", "dumbbell", "other"]);
  });
});
