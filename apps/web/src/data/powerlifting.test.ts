import { describe, expect, it } from "vitest";
import { GEAR, type Exercise, type Level } from "@liftlog/shared";
import { makeExercise } from "../test-fixtures";
import { isHeavyPlan } from "./heavy-plan";
import { HEAVY_FOR, LIFT_SLUG, LIFTS, powerliftingSession, SPOTS } from "./powerlifting";
import type { Place } from "./places";

const SLUGS = [...Object.values(LIFT_SLUG), ...LIFTS.flatMap((l) => SPOTS[l].map((s) => s.slug)), "Leg_Press", "Plank", "Bent_Over_Barbell_Row", "Standing_Military_Press", "Triceps_Pushdown", "Lying_Leg_Curls", "Wide-Grip_Lat_Pulldown"];
const bySlug = new Map<string, Exercise>([...new Set(SLUGS)].map((slug, i) => [slug, makeExercise({ id: `00000000-0000-5000-8000-${String(i).padStart(12, "0")}`, slug, name: slug })]));
const place = { gear: [...GEAR], dumbbells: null, kettlebells: null, barKg: 20, platesKg: [25, 20, 15, 10, 5, 2.5, 1.25], maxBarKg: null } as unknown as Place;
const ids = { warmup: "w", lift: "l", variation: "v", support: "s" };
const make = (lift: (typeof LIFTS)[number], spot = 0, level: Level = "advanced", library = bySlug) => powerliftingSession({ lift, reps: HEAVY_FOR[level], spot: SPOTS[lift][spot]!, level, place, bySlug: library, bests: new Map(), ids });
const slugsIn = (d: ReturnType<typeof make>, part: string, library = bySlug) => d.exercises.filter((e) => e.partId === part).map((e) => [...library.values()].find((x) => x.id === e.exerciseId)!.slug);

describe("a powerlifting session", () => {
  it("has the lift with a heavy set, the variation for the weak point and supporting exercises", () => {
    for (const lift of LIFTS) for (const [i, spot] of SPOTS[lift].entries()) {
      const d = make(lift, i);
      expect(d.parts!.map((p) => p.id)).toEqual(["w", "l", "v", "s"]);
      expect(slugsIn(d, "l")).toEqual([LIFT_SLUG[lift]]);
      expect(isHeavyPlan(d.exercises[0]!.heavy.list ?? [])).toBe(true);
      expect(slugsIn(d, "v")).toEqual([spot.slug]);
      expect(slugsIn(d, "s")).not.toContain(spot.slug);
    }
  });
  it("is shorter and less heavy for a beginner", () => {
    const heavy = (level: Level) => make("squat", 0, level).exercises[0]!.heavy.list!.filter((s) => s.setType !== "warmup");
    expect(heavy("beginner").map((s) => s.reps)).toEqual([5, 5, 5]);
    expect(heavy("advanced").map((s) => s.reps)).toEqual([1, 3, 3, 3]);
    expect(slugsIn(make("squat", 0, "beginner"), "s")).toHaveLength(2);
  });
  it("leaves out a variation the phone doesn't have yet", () => {
    const old = new Map([...bySlug].filter(([slug]) => slug !== "Paused_Squat"));
    expect(make("squat", 0, "advanced", old).parts!.map((p) => p.id)).toEqual(["w", "l", "s"]);
  });
});
