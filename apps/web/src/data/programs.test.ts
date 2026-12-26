import type { Exercise } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { buildProgram, DAYS, doseFor, EQUIPMENT, freeName, GOALS } from "./programs";

const exercise = (over: Partial<Exercise>) => ({ id: "x", name: "Bench", equipment: "barbell", primaryMuscles: ["chest"], trackingType: "weight_reps", ...over }) as Exercise;

describe("buildProgram", () => {
  it("gives a full week without repeats in a day for every answer", () => {
    for (const goal of GOALS) for (const days of DAYS) for (const equipment of EQUIPMENT) {
      const p = buildProgram({ goal, days, equipment });
      expect(p.days).toHaveLength(days);
      expect(new Set(p.days.map((d) => d.name)).size).toBe(days);
      for (const d of p.days) {
        const slugs = d.exercises.map((e) => e.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
        expect(slugs.length, `${goal} ${days} ${equipment} ${d.name}`).toBeGreaterThanOrEqual(3);
        for (const e of d.exercises) expect(e.options).toContain(e.slug);
      }
    }
  });
});

describe("doseFor", () => {
  it("takes the weight from the log, with reps left at the top of the range", () => {
    expect(doseFor("strength", "main", exercise({}), 100).list[0]).toMatchObject({ reps: 4, repsMax: 6, weightKg: 77.5 });
    expect(doseFor("strength", "main", exercise({}), undefined).list[0]!.weightKg).toBeNull();
  });
  it("plans seconds for holds", () => {
    expect(doseFor("muscle", "core", exercise({ trackingType: "duration" }), undefined).list[0]).toMatchObject({ reps: null, durationSeconds: 30 });
  });
});

it("doesn't reuse a routine's name", () => {
  expect(freeName("Push", [{ routine: { name: "Push" } }] as never)).toBe("Push 2");
});
