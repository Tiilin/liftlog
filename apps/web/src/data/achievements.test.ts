import type { Exercise, MetricId, Workout, WorkoutSet } from "@liftlog/shared";
import { metricsFor } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { isBadgeArt, FALLBACK_ART } from "../badge-art";
import { ACHIEVEMENTS_REV, startWatching } from "./achievements-seen";
import { ACTIVITIES, type Activity } from "./activities";
import { achievementDefs, achievementLook, biggestFirst, computeAchievements, formatProgress, isNews, recentlyUnlocked, SERIES } from "./achievements";
import { KNOWN_WODS } from "./wods";
import { WORKOUT_VOLUME_TIERS } from "./workout-badges";
import type { ExerciseRecord } from "./records";
import type { WorkoutFacts } from "./profile-stats";

let n = 0;
function fact(start: Date, opts: Partial<Omit<WorkoutFacts, "workout">> & { workout?: Partial<Workout>; minutes?: number; routineId?: string; variant?: "heavy" | "light" } = {}): WorkoutFacts {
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
      ...opts.workout,
    },
    durationMin: opts.minutes ?? 60,
    volumeKg: opts.volumeKg ?? 0,
    reps: opts.reps ?? 0,
    muscleSets: {},
    exerciseSets: opts.exerciseSets ?? [],
    exerciseIds: opts.exerciseIds ?? [],
    bestKgByExercise: {},
    bestRepsByExercise: {},
    records: opts.records ?? [],
    logged: opts.logged,
    goalsReached: opts.goalsReached,
    beaten: opts.beaten,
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

describe("achievements for activities, trophies and the rest (#211)", () => {
  const at = (day: number, hour = 18) => new Date(2026, 10, day, hour);
  const done = (slug: Activity["slug"], km: number | null, day: number) =>
    fact(at(day), { logged: { activity: ACTIVITIES.find((a) => a.slug === slug)!, set: { distanceM: km === null ? null : km * 1000 } as WorkoutSet } });
  const open = (facts: WorkoutFacts[], prefix: string) => computeAchievements(facts, 3).filter((a) => a.id.startsWith(prefix) && a.unlockedAt).map((a) => a.id);
  const exercise = (over: Partial<Exercise>) => ({ exercise: { id: "e", primaryMuscles: [], secondaryMuscles: [], category: "strength", calisthenics: false, crossfit: false, isCustom: false, ownerId: null, ...over } as Exercise, sets: 1 });

  it("distance in one go counts from exactly the distance", () => {
    expect(open([done("Running_Outdoor", 4.99, 2)], "run-")).toEqual([]);
    expect(open([done("Running_Outdoor", 5, 2)], "run-")).toEqual(["run-5"]);
    expect(open([done("Running_Outdoor", 21.09, 2)], "run-")).toEqual(["run-5", "run-10"]);
    expect(open([done("Trail_Running_Walking", 21.1, 2)], "run-")).toEqual(["run-5", "run-10", "run-21.1"]);
    expect(open([done("Running_Outdoor", 42.2, 2)], "run-")).toHaveLength(4);
    expect(open([done("Walking_Outdoor", 10, 2)], "walk-")).toEqual(["walk-10"]);
    expect(open([done("Walking_Outdoor", 10, 2)], "run-")).toEqual([]);
    expect(open([done("Bicycling", 49.9, 2)], "ride-")).toEqual([]);
    expect(open([done("Mountain_Biking", 100, 2)], "ride-")).toEqual(["ride-50", "ride-100"]);
    expect(open([done("Swimming_Pool", 0.999, 2)], "swim-")).toEqual([]);
    expect(open([done("Swimming_Open_Water", 3, 2)], "swim-")).toEqual(["swim-1000", "swim-3000"]);
  });

  it("distance in total adds up per way of moving", () => {
    const facts = [done("Running_Outdoor", 15, 2), done("Walking_Outdoor", 10, 3), done("Bicycling", 60, 4), done("Mountain_Biking", 39.9, 5), done("Swimming_Pool", 1.25, 6), done("Swimming_Open_Water", 0.75, 7)];
    const s = computeAchievements(facts, 3);
    expect(get(s, "foot-25").unlockedAt).toBe(facts[1]!.workout.finishedAt);
    expect(formatProgress(get(s, "foot-100"))).toBe("25 / 100 km");
    expect(get(s, "wheels-100").unlockedAt).toBeNull();
    expect(formatProgress(get(s, "wheels-100"))).toBe("99.9 / 100 km");
    expect(get(s, "water-2").unlockedAt).toBe(facts[5]!.workout.finishedAt);
    expect(formatProgress(get(s, "swim-3000"))).toBe("1.25 / 3 km");
    // Many short ones don't lose anything to rounding.
    expect(open(Array.from({ length: 250 }, (_, i) => done("Running_Outdoor", 0.1, i)), "foot-")).toEqual(["foot-25"]);
  });

  it("the first activity counts without a distance; a triathlete needs all three in the same week", () => {
    expect(open([done("Walking_Outdoor", null, 2)], "activity-first")).toHaveLength(1);
    expect(open([fact(at(2))], "activity-first")).toEqual([]);
    expect(open([done("Cross_Country_Skiing", 90, 2)], "activity-first")).toHaveLength(1);
    expect(open([done("Cross_Country_Skiing", 90, 2), done("SkiErg", 90, 3)], "foot-")).toEqual([]);
    // Monday 2 to Sunday 8 November.
    expect(open([done("Running_Outdoor", 1, 2), done("Bicycling", 1, 4), done("Swimming_Pool", 1, 8)], "triathlete")).toHaveLength(1);
    expect(open([done("Running_Outdoor", 1, 2), done("Bicycling", 1, 4), done("Swimming_Pool", 1, 9)], "triathlete")).toEqual([]);
    expect(open([done("Walking_Outdoor", 1, 2), done("Bicycling", 1, 4), done("Swimming_Pool", 1, 8)], "triathlete")).toEqual([]);
  });

  it("counts different yoga, calisthenics and functional fitness exercises, and your own", () => {
    const some = (n: number, over: Partial<Exercise>) => fact(at(2), { exerciseSets: Array.from({ length: n }, (_, i) => exercise({ id: `e${i}`, ...over })) });
    expect(open([some(9, { category: "yoga" }), some(9, { category: "yoga" })], "yoga")).toEqual([]);
    expect(open([some(25, { category: "yoga" })], "yoga")).toEqual(["yoga-10", "yoga-25"]);
    expect(open([some(10, { calisthenics: true })], "calisthenics")).toEqual(["calisthenics-10"]);
    expect(open([some(10, { crossfit: true })], "crossfit")).toEqual(["crossfit-10"]);
    expect(open([some(1, { isCustom: true, ownerId: "u" })], "inventor")).toHaveLength(1);
    expect(open([some(1, { isCustom: true, ownerId: "a friend" })], "inventor")).toEqual([]);
  });

  it("all six body parts in a week, by primary muscle and without cardio", () => {
    const parts = (day: number, muscles: string[], category = "strength") => fact(at(day), { exerciseSets: muscles.map((m) => exercise({ primaryMuscles: [m] as Exercise["primaryMuscles"], category: category as Exercise["category"] })) });
    expect(open([parts(2, ["chest", "shoulders", "triceps"]), parts(8, ["lats", "quadriceps", "abdominals"])], "body")).toEqual(["body-1"]);
    expect(open([parts(2, ["chest", "shoulders", "triceps"]), parts(9, ["lats", "quadriceps", "abdominals"])], "body")).toEqual([]);
    expect(open([parts(2, ["chest", "shoulders", "triceps", "lats", "abdominals"]), parts(3, ["quadriceps"], "cardio")], "body")).toEqual([]);
    const weeks = Array.from({ length: 10 }, (_, i) => parts(2 + i * 7, ["chest", "shoulders", "triceps", "lats", "quadriceps", "abdominals"]));
    expect(open(weeks.slice(1), "body")).toEqual(["body-1"]);
    expect(open(weeks, "body")).toEqual(["body-1", "body-10"]);
  });

  it("WODs count when finished, and As written only at Rx", () => {
    const fran = KNOWN_WODS.find((w) => w.id === "fran")!;
    const wod = (over: object, parts: number | null = null) => fact(at(2), { workout: { wod: { ...fran, ...over, result: { seconds: 300, rounds: 0, reps: 0, parts, splits: [] } } as Workout["wod"] } });
    expect(open([wod({ level: "rx" })], "wod")).toEqual(["wods-1", "wod-rx"]);
    expect(open([wod({ level: "beginner", moves: fran.moves.map((m) => ({ ...m, kg: m.kg === null ? null : 15 })) })], "wod")).toEqual(["wods-1"]);
    expect(open([wod({ level: "rx" }, 2)], "wod")).toEqual([]);
    expect(open(Array.from({ length: 10 }, () => wod({ level: "rx" })), "wods-")).toEqual(["wods-1", "wods-10"]);
  });

  it("training with friends", () => {
    const along = (...names: string[]) => fact(at(2), { workout: { morePartners: names.map((name) => ({ userId: name, name })) } });
    expect(open([along()], "friends")).toEqual([]);
    expect(open([along("Sam", "Robin")], "f")).toEqual(["friends-1"]);
    expect(open([along("Sam", "Robin", "Noa")], "full-house")).toHaveLength(1);
    expect(open(Array.from({ length: 10 }, () => along("Sam")), "friends")).toEqual(["friends-1", "friends-10"]);
  });

  it("goals count once per exercise", () => {
    expect(open([fact(at(2), { goalsReached: ["a"] }), fact(at(3), { goalsReached: ["a"] })], "goals")).toEqual(["goals-1"]);
    expect(open([fact(at(2), { goalsReached: ["a", "b"] }), fact(at(3), { goalsReached: ["c", "d", "e"] })], "goals")).toEqual(["goals-1", "goals-5"]);
  });

  it("trophies are counted as the history shows them", () => {
    const won = (exerciseId: string, ids: MetricId[], tracking: "weight_reps" | "reps_only" = "weight_reps"): ExerciseRecord => ({
      exerciseId, tracking, values: metricsFor(tracking).filter((m) => ids.includes(m.id)).map((metric) => ({ metric, value: 2, previous: 1, set: {} as WorkoutSet })),
    });
    const five = Array.from({ length: 5 }, (_, i) => fact(at(2 + i), { records: [won("squat", ["heaviest", "bestSetVolume"]), won("bench", ["bestSetVolume"]), won("pull-up", ["bestReps"], "reps_only")], beaten: 5 }));
    const s = computeAchievements(five, 3);
    expect(["cupWeight-10", "cupVolume-10", "cupReps-10", "beaten-25"].map((id) => [id, get(s, id).value, get(s, id).unlockedAt !== null])).toEqual([["cupWeight-10", 5, false], ["cupVolume-10", 10, true], ["cupReps-10", 5, false], ["beaten-25", 25, true]]);
    expect(get(s, "hat-trick").unlockedAt).toBe(five[0]!.workout.finishedAt);
    expect(get(s, "full-set").unlockedAt).toBeNull();
    expect(open([fact(at(2), { records: [won("squat", ["heaviest", "bestSetVolume", "e1rm"]), won("bench", ["e1rm"])] })], "full-set")).toHaveLength(1);
    expect(open([fact(at(2), { records: [won("squat", ["e1rm"]), won("bench", ["e1rm"])] })], "hat-trick")).toEqual([]);
  });

  it("every id is used once, and the steps of a series rise", () => {
    const defs = achievementDefs(3);
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length);
    for (const id of Object.keys(SERIES)) {
      const targets = defs.filter((d) => d.series === id).map((d) => d.target!);
      expect(targets.length, id).toBeGreaterThan(1);
      expect(targets, id).toEqual([...targets].sort((a, b) => a - b));
    }
  });

  it("lists the biggest first when one workout unlocks several", () => {
    const run = done("Running_Outdoor", 21.1, 2);
    expect(biggestFirst(recentlyUnlocked(computeAchievements([run], 3)).filter((a) => a.id.startsWith("run-"))).map((a) => a.id)).toEqual(["run-21.1", "run-10", "run-5"]);
  });

  it("what old workouts earned is not news for friends, except the achievements that were there already", () => {
    expect(isNews({ id: "run-5", unlockedAt: "2026-12-20T10:00:00.000Z" })).toBe(false);
    expect(isNews({ id: "run-5", unlockedAt: "2026-12-30T10:00:00.000Z" })).toBe(true);
    expect(isNews({ id: "workouts-10", unlockedAt: "2026-12-20T10:00:00.000Z" })).toBe(true);
    expect(isNews({ id: "run-5", unlockedAt: null })).toBe(false);
  });

  it("new achievements unlock quietly the first time a device sees them", () => {
    const now = new Date("2026-12-30T10:00:00.000Z");
    const old = { since: "2026-12-01T00:00:00.000Z", ids: ["workouts-1"] };
    const started = startWatching(old, ["workouts-1", "run-5"], now)!;
    expect(started).toEqual({ since: now.toISOString(), ids: ["workouts-1", "run-5"], rev: ACHIEVEMENTS_REV });
    expect(startWatching(started, ["workouts-1", "run-5", "run-10"], now)).toBeNull();
    expect(startWatching(null, ["run-5"], now)?.ids).toEqual(["run-5"]);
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
    expect(achievementLook("run-21.1")).toEqual({ icon: "bib", tier: "gold", mark: "21.1 km" });
    expect(achievementLook("from-a-newer-app")).toEqual({ icon: FALLBACK_ART, tier: "gold" });
    expect(isBadgeArt("🥈")).toBe(false);
  });
});
