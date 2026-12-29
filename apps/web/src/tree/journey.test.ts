import { describe, expect, it } from "vitest";
import type { WorkoutFacts } from "../data/profile-stats";
import { treeYears } from "../data/tree-rings";
import { cameraFor, DATES, datesOf, journeyOf, LAYER, lookAt, pointAt, posOfWeek, viewOf, weekAt, weekUnder, type JourneyYear } from "./journey";

const fact = (at: Date): WorkoutFacts => {
  const iso = at.toISOString();
  return {
    workout: { id: iso, userId: "u", routineId: null, variant: null, startedAt: iso, finishedAt: iso, notes: null, createdAt: iso, updatedAt: iso, deletedAt: null },
    durationMin: 60, volumeKg: 1000, reps: 50, muscleSets: {}, exerciseSets: [], exerciseIds: [], bestKgByExercise: {}, bestRepsByExercise: {}, records: [],
  };
};
const now = new Date(2026, 11, 18, 12); // Friday, week 51
const view = viewOf(390, 844);
/** Newest first, as `workoutFacts` gives them. */
const facts = [new Date(2026, 11, 16, 18), new Date(2026, 11, 16, 7), new Date(2026, 11, 14, 7), new Date(2026, 10, 30, 7), new Date(2025, 10, 30, 7)].map(fact);
const years = journeyOf(treeYears(facts, now), facts, "u", view);
const year = years.at(-1)!;

describe("the way through a year of rings", () => {
  it("puts the workouts on their days, in the order they were done", () => {
    expect(years.map((y) => y.tree.year)).toEqual([2025, 2026]);
    const last = year.weeks.at(-1)!;
    expect(last.days.map((d) => d.length)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    expect(last.days[2]!.map((f) => new Date(f.workout.startedAt).getHours())).toEqual([7, 18]);
    expect(last.dates[0]).toEqual(new Date(2026, 11, 14));
  });

  it("has a layer for every workout, and leaves no gaps between the weeks", () => {
    const [last, rest, before] = [year.weeks.at(-1)!, year.weeks.at(-2)!, year.weeks.at(-3)!];
    expect(last.outer - last.inner).toBe(DATES + 3 * LAYER);
    expect(before.outer - before.inner).toBe(DATES + LAYER);
    expect(rest.outer - rest.inner).toBeLessThan(before.outer - before.inner);
    year.weeks.slice(1).forEach((w, i) => expect(w.inner).toBe(year.weeks[i]!.outer));
    expect(year.weeks[0]!.inner).toBe(year.heart);
  });

  it("starts with the whole tree, goes in to the last week and ends at the first", () => {
    expect(lookAt(year, 0).close).toBe(0);
    expect(lookAt(year, -50)).toEqual(lookAt(year, 0));
    const last = year.weeks.length - 1;
    year.weeks.forEach((_, i) => {
      const look = lookAt(year, posOfWeek(year, i));
      expect(look.close).toBe(1);
      expect(weekAt(year, look.r)).toBe(i);
    });
    expect(posOfWeek(year, last)).toBeLessThan(posOfWeek(year, 0));
    expect(posOfWeek(year, 0)).toBe(year.length);
  });

  it("finds the week that is touched, close up and in the whole tree", () => {
    const spot = (y: JourneyYear, pos: number, i: number, angle: number) => {
      const cam = cameraFor(y, lookAt(y, pos), view);
      const [x, z] = pointAt(y, (y.weeks[i]!.inner + y.weeks[i]!.outer) / 2, angle);
      return weekUnder(y, cam, cam.x + x * cam.s, cam.y + z * cam.s);
    };
    for (let i = 0; i < year.weeks.length; i++) {
      expect(spot(year, posOfWeek(year, i), i, 0)).toBe(i);
      expect(spot(year, 0, i, 2)).toBe(i);
    }
    const far = cameraFor(year, lookAt(year, 0), view);
    expect(weekUnder(year, far, 2, 2)).toBeNull();
    const heart = pointAt(year, 0, 0);
    expect(weekUnder(year, far, far.x + heart[0] * far.s, far.y + heart[1] * far.s)).toBeNull();
  });

  it.each([[390, 844], [393, 659]])("shows the whole tree above what is written below it, at %i x %i", (w, h) => {
    const small = viewOf(w, h);
    const [y] = journeyOf(treeYears(facts, now).slice(1), facts, "u", small);
    const cam = cameraFor(y!, lookAt(y!, 0), small);
    for (let a = 0; a < 6.28; a += 0.3) {
      const [x, z] = pointAt(y!, y!.wood, a);
      expect(cam.x + x * cam.s).toBeGreaterThan(0);
      expect(cam.x + x * cam.s).toBeLessThan(w);
      expect(cam.y + z * cam.s).toBeGreaterThan(90);
      expect(cam.y + z * cam.s).toBeLessThan(h - 258);
    }
  });

  it("writes the dates of a week without the years", () => {
    const newYear = journeyOf(treeYears([fact(new Date(2026, 0, 1, 7))], now), [], "u", view)[0]!.weeks[0]!;
    expect(newYear.dates[0]!.getFullYear()).toBe(2025);
    expect(datesOf(newYear)).not.toMatch(/20\d\d/);
    expect(datesOf(newYear)).toMatch(/29.*4|4.*29/);
  });
});
