import { MUSCLE_GROUPS, type MuscleGroup } from "@liftlog/shared";
import { expect, it } from "vitest";
import { animationFor } from "../exercise-animation/moves";
import { STRETCH_SECONDS, STRETCHES, stretchPlan, trainedLoad } from "./stretch-plan";

const bySlug = new Map(STRETCHES.map((s) => [s.slug, { id: s.slug }]));
const plan = (load: Partial<Record<MuscleGroup, number>>) => stretchPlan(new Map(Object.entries(load) as [MuscleGroup, number][]), bySlug)!;
const names = (load: Partial<Record<MuscleGroup, number>>) => plan(load).items.map((i) => i.name);

it("has a drawn stretch for every muscle", () => {
  for (const m of MUSCLE_GROUPS) expect(STRETCHES.some((s) => (s.eases[m] ?? 0) >= 0.7), m).toBe(true);
  for (const s of STRETCHES) expect(animationFor(s), s.slug).toBeDefined();
});

it("stretches what was trained the most, and nothing else", () => {
  expect(names({ chest: 9, shoulders: 6, triceps: 7 })).toEqual(["Shoulder stretch", "Triceps stretch", "Chest and arm stretch"]);
  const legs = names({ quadriceps: 10, hamstrings: 7, glutes: 6, calves: 4 });
  expect(legs).toContain("Hip and thigh stretch");
  expect(legs).toContain("Hamstring stretch");
  expect(legs).not.toContain("Chest and arm stretch");
});

it("takes about five minutes at most, with both sides alike", () => {
  const all = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 5]));
  for (const load of [all, { chest: 9, shoulders: 6, triceps: 7 }, { quadriceps: 10, hamstrings: 7, glutes: 6, calves: 4 }, { biceps: 3 }]) {
    const p = plan(load);
    expect(p.seconds).toBeLessThan(STRETCH_SECONDS + 30);
    for (const i of p.items) expect(p.steps.filter((s) => s.slug === i.slug)).toHaveLength(i.sides ? 2 : 1);
    for (const s of p.steps) expect(s.into).toBeGreaterThanOrEqual(12);
  }
});

it("offers nothing when nothing was trained", () => {
  expect(stretchPlan(trainedLoad([]), bySlug)).toBeNull();
});
