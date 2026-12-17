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
