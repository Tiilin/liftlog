import { describe, expect, it } from "vitest";
import { makeExercise } from "../test-fixtures";
import { CALISTHENICS_CHIP, CROSSFIT_CHIP, categoryGroup, categoryLabel, EMPTY_FILTER, facets, filterExercises, OWN_CHIP, PREGNANCY_CHIP } from "./filter";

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

describe("category filter", () => {
  const mixed = [
    makeExercise({ name: "Barbell Squat", category: "strength" }),
    makeExercise({ name: "Clean and Jerk", category: "olympic weightlifting" }),
    makeExercise({ name: "Sumo Deadlift", category: "powerlifting" }),
    makeExercise({ name: "Atlas Stones", category: "strongman" }),
    makeExercise({ name: "Hamstring Stretch", category: "stretching", equipment: null }),
    makeExercise({ name: "Calf Stretch", category: "stretching", equipment: "body only" }),
    makeExercise({ name: "Rowing, Stationary", category: "cardio" }),
    makeExercise({ name: "Box Jump", category: "plyometrics" }),
    makeExercise({ name: "Sun Salutation", category: "yoga" }),
  ];

  it("folds powerlifting, olympic weightlifting and strongman into Strength", () => {
    expect(names(filterExercises(mixed, { ...EMPTY_FILTER, category: "strength" }))).toEqual([
      "Atlas Stones",
      "Barbell Squat",
      "Clean and Jerk",
      "Sumo Deadlift",
    ]);
  });

  it("combines with search and the other filters", () => {
    expect(names(filterExercises(mixed, { ...EMPTY_FILTER, category: "stretching" }))).toEqual(["Calf Stretch", "Hamstring Stretch"]);
    expect(names(filterExercises(mixed, { ...EMPTY_FILTER, category: "stretching", query: "ham" }))).toEqual(["Hamstring Stretch"]);
    expect(names(filterExercises(mixed, { ...EMPTY_FILTER, category: "stretching", equipment: "other" }))).toEqual(["Hamstring Stretch"]);
    expect(filterExercises(mixed, { ...EMPTY_FILTER, category: "cardio", query: "jump" })).toEqual([]);
  });

  it("lists groups in a fixed order with unknown categories after, no code change needed", () => {
    expect(facets(mixed).categories).toEqual(["strength", "stretching", "cardio", "plyometrics", "yoga"]);
    expect(names(filterExercises(mixed, { ...EMPTY_FILTER, category: "yoga" }))).toEqual(["Sun Salutation"]);
    expect(categoryGroup("yoga")).toBe("yoga");
    expect(categoryLabel("yoga")).toBe("Yoga");
    expect(categoryLabel("stretching")).toBe("Stretching");
  });
});

describe("facets", () => {
  it("lists distinct sorted values", () => {
    const f = facets(list);
    expect(f.muscles).toEqual(["abdominals", "chest", "quadriceps", "triceps"]);
    expect(f.equipment).toEqual(["barbell", "body only", "dumbbell", "other"]);
  });
});

describe("pregnancy chip", () => {
  const list = [
    makeExercise({ name: "Leg Press", pregnancyFriendly: true }),
    makeExercise({ name: "Barbell Squat" }),
    makeExercise({ name: "Warrior II (Virabhadrasana II)", category: "yoga", pregnancyFriendly: true }),
    makeExercise({ name: "Handstand (Adho Mukha Vrksasana)", category: "yoga", pregnancyFriendly: false }),
  ];

  it("comes last and only when some exercise is flagged", () => {
    expect(facets(list).categories).toEqual(["strength", "yoga", PREGNANCY_CHIP]);
    expect(facets(list.map((e) => ({ ...e, pregnancyFriendly: undefined }))).categories).toEqual(["strength", "yoga"]);
    expect(categoryLabel(PREGNANCY_CHIP)).toBe("Pregnancy");
  });

  it("shows flagged exercises across categories and combines with search", () => {
    expect(names(filterExercises(list, { ...EMPTY_FILTER, category: PREGNANCY_CHIP }))).toEqual(["Leg Press", "Warrior II (Virabhadrasana II)"]);
    expect(names(filterExercises(list, { ...EMPTY_FILTER, category: PREGNANCY_CHIP, query: "warrior" }))).toEqual(["Warrior II (Virabhadrasana II)"]);
  });
});

describe("calisthenics chip", () => {
  const list = [
    makeExercise({ name: "Barbell Squat" }),
    makeExercise({ name: "Pullups", calisthenics: true }),
    makeExercise({ name: "Calf Stretch", category: "stretching" }),
    makeExercise({ name: "Handstand (Adho Mukha Vrksasana)", category: "yoga", calisthenics: true }),
  ];

  it("comes right after Strength and only when some exercise is flagged", () => {
    expect(facets(list).categories).toEqual(["strength", CALISTHENICS_CHIP, "stretching", "yoga"]);
    expect(facets(list.map((e) => ({ ...e, calisthenics: undefined }))).categories).toEqual(["strength", "stretching", "yoga"]);
    expect(categoryLabel(CALISTHENICS_CHIP)).toBe("Calisthenics");
  });

  it("shows flagged exercises across categories, which stay in their own category too", () => {
    expect(names(filterExercises(list, { ...EMPTY_FILTER, category: CALISTHENICS_CHIP }))).toEqual(["Handstand (Adho Mukha Vrksasana)", "Pullups"]);
    expect(names(filterExercises(list, { ...EMPTY_FILTER, category: "strength" }))).toEqual(["Barbell Squat", "Pullups"]);
  });

  it("own exercises get a chip of their own, first, only when there are any", () => {
    const own = makeExercise({ name: "Belt squat", isCustom: true, ownerId: "u1" });
    const squat = makeExercise({ name: "Squat" });
    expect(facets([squat]).categories).not.toContain(OWN_CHIP);
    expect(facets([squat, own]).categories[0]).toBe(OWN_CHIP);
    expect(filterExercises([squat, own], { ...EMPTY_FILTER, category: OWN_CHIP })).toEqual([own]);
  });
});

describe("Functional chip", () => {
  const list = [
    makeExercise({ name: "Barbell Squat", crossfit: true }),
    makeExercise({ name: "Leg Press" }),
    makeExercise({ name: "Pullups", calisthenics: true, crossfit: true }),
    makeExercise({ name: "Rowing, Stationary", category: "cardio", crossfit: true }),
  ];
  it("gathers flagged exercises across categories, after Calisthenics", () => {
    expect(facets(list).categories).toEqual(["strength", CALISTHENICS_CHIP, CROSSFIT_CHIP, "cardio"]);
    expect(names(filterExercises(list, { ...EMPTY_FILTER, category: CROSSFIT_CHIP }))).toEqual(["Barbell Squat", "Pullups", "Rowing, Stationary"]);
    expect(categoryLabel(CROSSFIT_CHIP)).toBe("Functional");
  });
  it("is hidden until the library has flagged exercises", () => {
    expect(facets(list.map((e) => ({ ...e, crossfit: undefined }))).categories).not.toContain(CROSSFIT_CHIP);
  });
});
