import { describe, expect, it } from "vitest";
import { exerciseImageUrl, inferTrackingType, isEmailAllowed, parseAllowlist } from "../src";

describe("allowlist", () => {
  it("normalizes case and whitespace", () => {
    const list = parseAllowlist(" A@x.se, b@Y.se ,,");
    expect(list.size).toBe(2);
    expect(isEmailAllowed(list, "a@X.SE ")).toBe(true);
    expect(isEmailAllowed(list, "c@x.se")).toBe(false);
  });
  it("is empty for undefined", () => {
    expect(parseAllowlist(undefined).size).toBe(0);
  });
});

describe("inferTrackingType", () => {
  it("handles common cases", () => {
    expect(inferTrackingType({ name: "Barbell Squat", category: "strength", equipment: "barbell" })).toBe("weight_reps");
    expect(inferTrackingType({ name: "Plank", category: "strength", equipment: "body only" })).toBe("duration");
    expect(inferTrackingType({ name: "Pushups", category: "strength", equipment: "body only" })).toBe("reps_only");
    expect(inferTrackingType({ name: "Rowing, Stationary", category: "cardio", equipment: "machine" })).toBe("distance_duration");
  });
});

describe("exerciseImageUrl", () => {
  it("builds a jsDelivr URL", () => {
    expect(exerciseImageUrl("3_4_Sit-Up/0.jpg")).toBe(
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/3_4_Sit-Up/0.jpg",
    );
  });
});

import { estimatedOneRepMax } from "../src";

describe("estimatedOneRepMax", () => {
  it("uses Epley and handles edge cases", () => {
    expect(estimatedOneRepMax(100, 5)).toBeCloseTo(116.67, 1);
    expect(estimatedOneRepMax(100, 1)).toBe(100);
    expect(estimatedOneRepMax(null, 5)).toBeNull();
    expect(estimatedOneRepMax(100, 0)).toBeNull();
  });
});

import { isoWeek, suggestLightTargets, suggestVariant } from "../src";

describe("routines", () => {
  it("computes ISO weeks", () => {
    expect(isoWeek(new Date(2026, 11, 17))).toBe(51);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53); // Fri 1 Jan 2027 belongs to 2026-W53
    expect(isoWeek(new Date(2027, 0, 4))).toBe(1);
  });

  it("suggests the variant by alternation mode", () => {
    const base = { variantsEnabled: true, heavyWeekParity: "even" as const };
    const w51 = new Date(2026, 11, 17);
    const w52 = new Date(2026, 11, 22);
    expect(suggestVariant({ ...base, alternation: "weekly" }, null, w51)).toBe("light");
    expect(suggestVariant({ ...base, alternation: "weekly" }, null, w52)).toBe("heavy");
    expect(suggestVariant({ ...base, alternation: "weekly", heavyWeekParity: "odd" }, null, w51)).toBe("heavy");
    expect(suggestVariant({ ...base, alternation: "per_session" }, "heavy", w51)).toBe("light");
    expect(suggestVariant({ ...base, alternation: "per_session" }, null, w51)).toBe("heavy");
    expect(suggestVariant({ ...base, alternation: "manual" }, "light", w51)).toBe("light");
    expect(suggestVariant({ ...base, variantsEnabled: false, alternation: "weekly" }, null, w51)).toBe("heavy");
  });

  it("suggests light targets from heavy ones", () => {
    expect(suggestLightTargets({ sets: 5, reps: 5, weightKg: 100 })).toEqual({ sets: 5, reps: 8, weightKg: 75 });
    expect(suggestLightTargets({ sets: 3, reps: 8, weightKg: 62.5 })).toEqual({ sets: 3, reps: 13, weightKg: 47.5 });
    expect(suggestLightTargets({ sets: null, reps: null, weightKg: null })).toEqual({ sets: null, reps: null, weightKg: null });
  });
});
