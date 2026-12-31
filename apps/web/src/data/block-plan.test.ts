import type { Meet, TrainingProfile } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { attemptsFor, blockNow, blockWeeks, currentMeet, expectedKg, liftPlanNow, meetTotal, meetWeeks, nextAttempt, strengthFrom } from "./block-plan";

const phases = (w: { phase: string }[]) => w.map((x) => x.phase).join(" ");
const meet = (over: Partial<Meet> = {}): Meet => ({ id: "00000000-0000-4000-8000-000000000001", name: "", date: "2027-03-13", lifts: "all", first: false, createdOn: "2026-12-30", ...over });

describe("blocks", () => {
  it("goes from five reps to one, then a lighter week, and begins again", () => {
    const block = { weeks: 6, from: "2026-12-28" } as const;
    expect(phases(blockWeeks(block, "2027-01-20"))).toBe("fives fives threes threes singles easy");
    expect(blockWeeks(block, "2027-02-10")[0]!.monday).toBe("2027-02-08");
  });
  it("begins anew after a meet", () => {
    const block = { weeks: 6, from: "2026-12-28" } as const;
    expect(blockNow({ block, meets: [meet({ done: true })] }, "2027-03-24")![0]!.monday).toBe("2027-03-22");
    expect(blockNow({ block, meets: [meet({ done: true })] }, "2027-03-17")![0]!.monday).toBe("2027-02-08");
    expect(blockNow({}, "2027-03-17")).toBeNull();
  });
  it("counts back from a meet, whatever time there is", () => {
    expect(phases(meetWeeks(meet(), "advanced"))).toBe("fives fives easy threes threes threes singles singles singles ease meet after");
    for (let n = 0; n < 60; n++) {
      const day = new Date(Date.UTC(2026, 11, 30 + n * 3)).toISOString().slice(0, 10);
      for (const level of ["beginner", "advanced"] as const) {
        const w = meetWeeks(meet({ date: day }), level);
        expect(w.length).toBeLessThanOrEqual(15);
        expect(phases(w)).toMatch(/^(fives )*(easy )?(threes )*(singles )*(ease )?meet after$/);
      }
    }
  });
  it("gets heavier towards the day", () => {
    const kgs = meetWeeks(meet(), "advanced").filter((w) => /fives|threes|singles/.test(w.phase)).map((w) => expectedKg(200, w, "advanced")!);
    expect(kgs).toEqual([...kgs].sort((a, b) => a - b));
    expect(kgs.at(-1)).toBeLessThan(200);
  });
  it("trains for the day that comes first", () => {
    const p = { sports: ["strength"], focus: "powerlifting", levels: { strength: "advanced" }, days: 4, routines: {}, meets: [meet()], goals: [{ id: "g", sport: "running", distanceM: 5000, name: "", date: "2027-02-01", targetSeconds: null, createdOn: "2026-12-30", startM: 3000 }] } as unknown as TrainingProfile;
    expect(liftPlanNow(p, "2026-12-30")).toBeNull();
    expect(liftPlanNow(p, "2027-02-16")?.meet?.id).toBe(p.meets![0]!.id);
    expect(currentMeet(p, "2027-03-14")).toBeNull();
  });
});

describe("attempts", () => {
  it("can always be loaded, and always go up", () => {
    expect(attemptsFor(200, false)).toEqual([182.5, 190, 200]);
    for (let max = 20; max < 400; max += 1.3) for (const first of [true, false]) for (const opener of [undefined, 20, 60, 300]) {
      const a = attemptsFor(max, first, opener);
      expect(a.every((k) => k % 2.5 === 0 && k >= 20)).toBe(true);
      expect(a[1] - a[0]).toBeGreaterThanOrEqual(2.5);
      expect(a[2] - a[1]).toBeGreaterThanOrEqual(2.5);
    }
  });
  it("follows how the last one went, and never goes down", () => {
    const plan = [182.5, 190, 200] as const;
    expect(nextAttempt(plan, [])).toBe(182.5);
    expect(nextAttempt(plan, [{ kg: 182.5, good: true }])).toBe(190);
    expect(nextAttempt(plan, [{ kg: 182.5, good: true, feel: "easy" }])).toBe(192.5);
    expect(nextAttempt(plan, [{ kg: 182.5, good: false }])).toBe(182.5);
    expect(nextAttempt(plan, [{ kg: 182.5, good: true, feel: "hard" }])).toBeLessThan(190);
    expect(nextAttempt(plan, [{ kg: 1, good: true }, { kg: 2, good: true }, { kg: 3, good: true }])).toBeNull();
  });
  it("needs a good one in every lift for a total", () => {
    expect(meetTotal({ lifts: "all", tries: { squat: [{ kg: 200, good: true }], bench: [{ kg: 100, good: false }], deadlift: [{ kg: 220, good: true }] } })).toBeNull();
    expect(meetTotal({ lifts: "bench", tries: { bench: [{ kg: 100, good: true }, { kg: 105, good: false }] } })).toBe(100);
  });
  it("reads the strength from the reps and what was left", () => {
    expect(strengthFrom({ weightKg: 180, reps: 1, rpe: 9 })).toBeCloseTo(188.6, 0);
    expect(strengthFrom({ weightKg: 100, reps: 15, rpe: 9 })).toBeNull();
  });
});
