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

  const t = (name: string, category: string, equipment: string | null) => inferTrackingType({ name, category, equipment });

  it("does not read hang cleans and snatches as holds", () => {
    expect(t("Hang Clean", "olympic weightlifting", "barbell")).toBe("weight_reps");
    expect(t("Kettlebell Hang Clean", "strength", "kettlebells")).toBe("weight_reps");
    expect(t("Smith Machine Hang Power Clean", "strength", "machine")).toBe("weight_reps");
  });

  it("logs static holds as time", () => {
    expect(t("Side Bridge", "strength", "body only")).toBe("duration");
    expect(t("Isometric Neck Exercise - Sides", "strength", "body only")).toBe("duration");
    expect(t("Battling Ropes", "strength", "other")).toBe("duration");
    expect(t("Push Up to Side Plank", "strength", "body only")).toBe("reps_only");
  });

  it("logs unweighted plyometrics as reps", () => {
    expect(t("Knee Tuck Jump", "plyometrics", "body only")).toBe("reps_only");
    expect(t("Front Box Jump", "plyometrics", "other")).toBe("reps_only");
    expect(t("Overhead Slam", "plyometrics", "medicine ball")).toBe("weight_reps");
  });

  it("logs bodyweight moves on bars, rings and balls as reps, but keeps weighted variants", () => {
    expect(t("Muscle Up", "strength", "other")).toBe("reps_only");
    expect(t("Ring Dips", "strength", "other")).toBe("reps_only");
    expect(t("Inverted Row", "strength", "other")).toBe("reps_only");
    expect(t("Exercise Ball Crunch", "strength", "exercise ball")).toBe("reps_only");
    expect(t("Weighted Pull Ups", "strength", "other")).toBe("weight_reps");
    expect(t("Weighted Ball Hyperextension", "strength", "exercise ball")).toBe("weight_reps");
    expect(t("Trap Bar Deadlift", "strength", "other")).toBe("weight_reps");
  });

  it("logs cardio without a distance as time or reps", () => {
    expect(t("Stairmaster", "cardio", "machine")).toBe("duration");
    expect(t("Burpees", "cardio", "body only")).toBe("reps_only");
    expect(t("Running, Treadmill", "cardio", "machine")).toBe("distance_duration");
  });

  it("logs carries and sled work as weight & distance (issue #47)", () => {
    expect(t("Farmer's Walk", "strongman", "other")).toBe("weight_distance");
    expect(t("Sled Push", "strongman", "other")).toBe("weight_distance");
    expect(t("Prowler Sprint", "cardio", "other")).toBe("weight_distance");
    expect(t("Sled Row", "strongman", "other")).toBe("weight_reps");
  });
});

describe("exerciseImageUrl", () => {
  it("builds a jsDelivr URL", () => {
    expect(exerciseImageUrl("3_4_Sit-Up/0.jpg")).toBe(
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/3_4_Sit-Up/0.jpg",
    );
  });

  it("serves our own yoga illustrations from this repo via jsDelivr", () => {
    expect(exerciseImageUrl("yoga/Yoga_Warrior_II.svg")).toBe(
      "https://cdn.jsdelivr.net/gh/Tiilin/liftlog@main/assets/exercises/yoga/Yoga_Warrior_II.svg",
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
    const none = { durationSeconds: null, distanceM: null };
    expect(suggestLightTargets({ sets: 5, reps: 5, weightKg: 100 })).toEqual({ sets: 5, reps: 8, weightKg: 75, ...none });
    expect(suggestLightTargets({ sets: 3, reps: 8, weightKg: 62.5 })).toEqual({ sets: 3, reps: 13, weightKg: 47.5, ...none });
    expect(suggestLightTargets({ sets: null, reps: null, weightKg: null })).toEqual({ sets: null, reps: null, weightKg: null, ...none });
    // Timed work and cardio: ~75 % of the time (5 s steps) and distance (100 m steps).
    expect(suggestLightTargets({ sets: 3, reps: null, weightKg: null, durationSeconds: 60 })).toMatchObject({ durationSeconds: 45, reps: null });
    expect(suggestLightTargets({ sets: 1, reps: null, weightKg: null, durationSeconds: 1800, distanceM: 8000 })).toMatchObject({ durationSeconds: 1350, distanceM: 6000 });
    expect(suggestLightTargets({ sets: 3, reps: null, weightKg: 60, distanceM: 20 })).toMatchObject({ weightKg: 45, distanceM: 20 });
  });
});
