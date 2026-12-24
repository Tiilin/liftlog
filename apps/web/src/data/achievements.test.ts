import { describe, expect, it } from "vitest";
import { isBadgeArt, FALLBACK_ART } from "../badge-art";
import { achievementDefs, achievementLook, computeAchievements, formatProgress, recentlyUnlocked } from "./achievements";
import { WORKOUT_VOLUME_TIERS } from "./workout-badges";
import type { ExerciseRecord } from "./records";
import type { WorkoutFacts } from "./profile-stats";

let n = 0;
function fact(start: Date, opts: Partial<Omit<WorkoutFacts, "workout">> & { minutes?: number; routineId?: string; variant?: "heavy" | "light" } = {}): WorkoutFacts {
  const startedAt = start.toISOString();
  const finishedAt = new Date(start.getTime() + (opts.minutes ?? 60) * 60000).toISOString();
  return {
    workout: {
      id: `w${n++}`,
      userId: "u",
      routineId: opts.routineId ?? null,
      variant: opts.variant ?? null,
      startedAt,
      finishedAt,
      notes: null,
      createdAt: startedAt,
      updatedAt: finishedAt,
      deletedAt: null,
    },
    durationMin: opts.minutes ?? 60,
    volumeKg: opts.volumeKg ?? 0,
    reps: opts.reps ?? 0,
    muscleSets: {},
    exerciseSets: [],
    exerciseIds: opts.exerciseIds ?? [],
    bestKgByExercise: {},
    bestRepsByExercise: {},
    records: opts.records ?? [],
  };
}
const record = (exerciseId: string): ExerciseRecord => ({ exerciseId, tracking: "weight_reps", values: [] });
const get = (s: ReturnType<typeof computeAchievements>, id: string) => s.find((a) => a.id === id)!;

describe("achievements", () => {
  it("nothing is unlocked without workouts, and progress starts at zero", () => {
    const s = computeAchievements([], 3);
    expect(s.every((a) => a.unlockedAt === null && a.value === 0)).toBe(true);
  });

  it("unlocks counts and volume at the workout that crossed the line", () => {
    const facts = Array.from({ length: 10 }, (_, i) => fact(new Date(2026, 10, 1 + i * 2, 18), { volumeKg: 700 }));
    const s = computeAchievements(facts, 3);
    expect(get(s, "workouts-1").unlockedAt).toBe(facts[0]!.workout.finishedAt);
    expect(get(s, "workouts-10").unlockedAt).toBe(facts[9]!.workout.finishedAt);
    expect(get(s, "volume-1000").unlockedAt).toBe(facts[1]!.workout.finishedAt); // 1,400 kg after two
    expect(get(s, "volume-6000").unlockedAt).toBe(facts[8]!.workout.finishedAt); // 6,300 kg after nine
    expect(get(s, "workouts-25")).toMatchObject({ unlockedAt: null, value: 10 });
    expect(formatProgress(get(s, "volume-40000"))).toBe("7 / 40 t");
  });

  it("counts personal records and different exercises over every workout", () => {
    const s = computeAchievements(
      [
        fact(new Date(2026, 10, 2, 18), { exerciseIds: ["squat", "bench"] }),
        fact(new Date(2026, 10, 4, 18), { exerciseIds: ["squat"] }),
        fact(new Date(2026, 10, 6, 18), { exerciseIds: ["squat", "plank"], records: [record("squat"), record("plank")] }),
      ],
      3,
    );
    expect(get(s, "records-1").unlockedAt).not.toBeNull();
    expect(get(s, "records-10").value).toBe(2);
    expect(get(s, "variety-10").value).toBe(3);
  });

  it("week streaks need the weekly goal every week in a row", () => {
    // Mondays 2, 9, 16 Nov (met twice each), then a gap, then 30 Nov.
    const weeks = [2, 9, 16, 30].flatMap((d) => [fact(new Date(2026, 10, d, 18)), fact(new Date(2026, 10, d + 2, 18))]);
    expect(get(computeAchievements(weeks, 2), "streak-2").unlockedAt).toBe(weeks[3]!.workout.finishedAt);
    expect(get(computeAchievements(weeks, 2), "streak-4")).toMatchObject({ unlockedAt: null, value: 3 });
    expect(get(computeAchievements(weeks, 3), "streak-2").unlockedAt).toBeNull();
    // Across the end of daylight saving (25 Oct 2026) the chain holds.
    const dst = [19, 26].map((d) => fact(new Date(2026, 9, d, 18)));
    expect(get(computeAchievements(dst, 1), "streak-2").unlockedAt).not.toBeNull();
  });

  it("fun ones: early bird, night owl, weekend, both routine variants", () => {
    const s = computeAchievements(
      [
        fact(new Date(2026, 10, 7, 6, 30)), // Sat
        fact(new Date(2026, 10, 8, 21, 15)), // Sun
        fact(new Date(2026, 10, 10, 18), { routineId: "r", variant: "heavy" }),
        fact(new Date(2026, 10, 17, 18), { routineId: "r", variant: "light" }),
      ],
      3,
    );
    for (const id of ["early-bird", "night-owl", "weekend", "heavy-light"]) expect(get(s, id).unlockedAt, id).not.toBeNull();
    expect(recentlyUnlocked(s)[0]!.id).toBe("heavy-light");
  });
});

describe("badge art", () => {
  it("every achievement and volume tier has illustrated art and a tier", () => {
    for (const d of achievementDefs(3)) {
      expect(isBadgeArt(d.icon), d.id).toBe(true);
      expect(["bronze", "silver", "gold"]).toContain(d.tier);
    }
    for (const t of WORKOUT_VOLUME_TIERS) expect(isBadgeArt(t.icon), t.title).toBe(true);
  });

  it("looks art up by achievement id, with a fallback for ids this app doesn't know", () => {
    expect(achievementLook("workouts-100")).toEqual({ icon: "medal-silver", tier: "silver" });
    expect(achievementLook("streak-52")).toEqual({ icon: "trophy", tier: "gold" });
    expect(achievementLook("from-a-newer-app")).toEqual({ icon: FALLBACK_ART, tier: "gold" });
    expect(isBadgeArt("🥈")).toBe(false);
  });
});
