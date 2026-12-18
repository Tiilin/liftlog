import { describe, expect, it } from "vitest";
import { muscleDistribution, weekStart, weekStreak, weeklyBuckets, workoutsByDay, type WorkoutFacts } from "./profile-stats";

const fact = (iso: string, durationMin = 60, volumeKg = 1000, reps = 50, muscleSets: Record<string, number> = { chest: 3 }): WorkoutFacts => ({
  workout: { id: iso, userId: "u", routineId: null, variant: null, startedAt: iso, finishedAt: iso, notes: null, createdAt: iso, updatedAt: iso, deletedAt: null },
  durationMin,
  volumeKg,
  reps,
  muscleSets,
  bestKgByExercise: {},
  bestRepsByExercise: {},
});

const now = new Date(2026, 11, 18, 12); // Friday 18 Dec 2026

describe("profile stats", () => {
  it("finds Monday as the week start", () => {
    expect(weekStart(now).getDate()).toBe(14);
    expect(weekStart(new Date(2026, 11, 14, 0, 5)).getDate()).toBe(14);
    expect(weekStart(new Date(2026, 11, 13, 23)).getDate()).toBe(7);
  });

  it("buckets the last weeks including empty ones", () => {
    const b = weeklyBuckets([fact(new Date(2026, 11, 15).toISOString()), fact(new Date(2026, 11, 16).toISOString()), fact(new Date(2026, 11, 2).toISOString())], now, 4);
    expect(b.map((x) => x.workouts)).toEqual([0, 1, 0, 2]);
    expect(b[3]).toMatchObject({ durationMin: 120, volumeKg: 2000, reps: 100 });
  });

  it("counts the week streak, tolerating an empty current week", () => {
    const weeks = [7, 14, 21].map((d) => fact(new Date(2026, 11, 18 - d).toISOString()));
    expect(weekStreak(weeks, now)).toBe(3);
    expect(weekStreak([...weeks, fact(new Date(2026, 11, 16).toISOString())], now)).toBe(4);
    expect(weekStreak([fact(new Date(2026, 10, 1).toISOString())], now)).toBe(0);
  });

  it("counts only weeks that met the weekly goal", () => {
    const d = (m: number, day: number) => fact(new Date(2026, m, day, 18).toISOString());
    // Two in the week of 30 Nov, two in the week of 7 Dec, one so far this week.
    const facts = [d(11, 1), d(11, 3), d(11, 8), d(11, 10), d(11, 15)];
    expect(weekStreak(facts, now, 2)).toBe(2); // this week not met yet, but doesn't break it
    expect(weekStreak([...facts, d(11, 17)], now, 2)).toBe(3);
    expect(weekStreak(facts, now, 3)).toBe(0);
  });

  it("sums muscles in a period and groups by day", () => {
    const facts = [fact("2026-12-17T10:00:00Z", 60, 0, 0, { chest: 3, triceps: 2 }), fact("2026-12-01T10:00:00Z", 60, 0, 0, { lats: 9 })];
    expect(muscleDistribution(facts, new Date(2026, 11, 10))).toEqual([["chest", 3], ["triceps", 2]]);
    expect(workoutsByDay(facts).get("2026-12-17")?.length).toBe(1);
  });
});
