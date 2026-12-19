import { describe, expect, it } from "vitest";
import { formatSet, isWorkingSet, setVolume, workoutVolume, type FormatSetInput, type SetLike } from "../src";

const set = (over: Partial<SetLike> = {}): SetLike => ({ setType: "normal", weightKg: 100, reps: 5, completedAt: "2026-12-19T10:00:00.000Z", deletedAt: null, ...over });

describe("working sets and volume", () => {
  it("counts completed, non-deleted sets that aren't warm-ups", () => {
    expect(isWorkingSet(set())).toBe(true);
    expect(isWorkingSet(set({ setType: "dropset" }))).toBe(true);
    expect(isWorkingSet(set({ setType: "warmup" }))).toBe(false);
    expect(isWorkingSet(set({ completedAt: null }))).toBe(false);
    expect(isWorkingSet(set({ deletedAt: "2026-12-19T11:00:00.000Z" }))).toBe(false);
    // The API passes Date objects.
    expect(isWorkingSet(set({ completedAt: new Date(), deletedAt: null }))).toBe(true);
  });

  it("is weight × reps, only when both are logged", () => {
    expect(setVolume(set())).toBe(500);
    expect(setVolume(set({ reps: null }))).toBeNull(); // weight & distance (carries)
    expect(setVolume(set({ weightKg: null }))).toBeNull();
  });

  it("sums working sets only", () => {
    expect(workoutVolume([set(), set({ setType: "warmup" }), set({ completedAt: null }), set({ weightKg: 60, reps: 10 }), set({ reps: null })])).toBe(1100);
    expect(workoutVolume([])).toBe(0);
  });
});

describe("formatSet", () => {
  const s = (over: Partial<FormatSetInput>): FormatSetInput => ({ setType: "normal", weightKg: null, reps: null, durationSeconds: null, distanceM: null, rpe: null, ...over });

  it("formats by tracking type", () => {
    expect(formatSet(s({ weightKg: 62.5, reps: 8, rpe: 8 }), "weight_reps")).toBe("62.5 kg × 8 @8");
    expect(formatSet(s({ reps: 12 }), "reps_only")).toBe("12 reps");
    expect(formatSet(s({ durationSeconds: 45 }), "duration")).toBe("45 s");
    expect(formatSet(s({ distanceM: 5000, durationSeconds: 1500 }), "distance_duration")).toBe("5 km · 25:00");
    expect(formatSet(s({ weightKg: 40, distanceM: 20 }), "weight_distance")).toBe("40 kg × 20 m");
  });

  it("has a short style for the app and a spelled-out one for Claude", () => {
    const warmup = s({ setType: "warmup", weightKg: 60, reps: 8, rpe: 6 });
    expect(formatSet(warmup, "weight_reps")).toBe("W 60 kg × 8 @6");
    expect(formatSet(warmup, "weight_reps", "long")).toBe("warmup 60 kg × 8 @RPE 6");
  });

  it("shows a dash for missing values", () => {
    expect(formatSet(s({ reps: 5 }), "weight_reps")).toBe("– kg × 5");
  });
});
