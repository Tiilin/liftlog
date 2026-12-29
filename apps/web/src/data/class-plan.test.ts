import { GEAR, WOD_LEVELS, type Exercise } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { CLASS_MINUTES, crossfitClass, partMinutes, sessionMinutes } from "./class-plan";
import { dailyWod } from "./daily-wod";
import { NO_EQUIPMENT, type Place } from "./places";
import { wodAt } from "./wod-levels";

const made = new Map<string, Exercise>();
const bySlug = {
  has: () => true,
  get: (slug: string) => {
    if (!made.has(slug)) made.set(slug, { id: slug, slug, name: slug, equipment: null, primaryMuscles: ["quadriceps"], trackingType: "weight_reps" } as unknown as Exercise);
    return made.get(slug);
  },
} as unknown as ReadonlyMap<string, Exercise>;
const gym: Place = { ...NO_EQUIPMENT, id: "gym", kind: "gym", gear: [...GEAR], platesKg: [25, 20, 15, 10, 5, 2.5, 1.25] };

describe("crossfitClass", () => {
  it("fills the time there is on every day, without going over it", () => {
    const left: Record<number, number[]> = { 30: [], 45: [], 60: [] };
    for (let d = 0; d < 60; d++) for (const level of WOD_LEVELS) for (const minutes of CLASS_MINUTES) for (const place of [gym, NO_EQUIPMENT]) {
      const wod = wodAt(dailyWod(new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10)), level);
      const draft = crossfitClass({ minutes, wod, index: d, level, place, bySlug, bests: new Map() });
      const kinds = draft.parts!.map((p) => p.kind);
      expect(kinds[0]).toBe("warmup");
      expect(kinds).toContain("wod");
      const over = sessionMinutes(draft, wod) - minutes;
      // Only a WOD that is too long in itself goes over.
      if (over > 0) expect(kinds).toEqual(["warmup", "wod"]);
      else left[minutes]!.push(-over);
      const w = partMinutes(draft.parts!.find((p) => p.kind === "wod")!, [], wod);
      if (over < -3) expect(minutes - 6 - w, `${minutes} min, WOD ${w}: ${kinds}`).toBeLessThan(5);
      if (minutes === 60 && w <= 20) expect(kinds).toEqual(expect.arrayContaining(["skill", "strength", "cooldown"]));
    }
    for (const m of CLASS_MINUTES) expect(left[m]!.reduce((a, b) => a + b, 0) / left[m]!.length).toBeLessThan(1);
  });
});
