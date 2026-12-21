import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { comparisonLine, finishHeadline, finishPageFacts, finishSubtitle, formatDuration, weekRing } from "./finish-page";
import type { FinishSummary } from "./rewards";
import { saveRoutine, startRoutineWorkout } from "./routines";
import { addExercises, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const base: FinishSummary = { workoutId: "w", beat: [], prs: [] };
const pr = { exercise: "Squat", label: "Heaviest" };

/** Same list as the Friday summary test: words that would shame, guilt or compare. */
const SHAME = /miss|didn'?t|did not|broke|break|lost|lose|behind|fail|lazy|skip|only|friends|than|should/i;

describe("finish page copy", () => {
  it("headline: weekly goal reached, then PRs, then milestones, then a plain one", () => {
    expect(finishHeadline({ ...base, weekCount: 3, weeklyGoal: 3, prs: [pr], workoutNumber: 50 })).toBe("Weekly goal reached");
    expect(finishHeadline({ ...base, weekCount: 2, weeklyGoal: 3, prs: [pr], workoutNumber: 50 })).toBe("1 new PR");
    expect(finishHeadline({ ...base, prs: [pr, pr] })).toBe("2 new PRs");
    expect(finishHeadline({ ...base, workoutNumber: 1 })).toBe("First workout done");
    expect(finishHeadline({ ...base, workoutNumber: 25 })).toBe("Workout 25 done");
    expect(finishHeadline({ ...base, workoutNumber: 150 })).toBe("Workout 150 done");
    expect(finishHeadline({ ...base, workoutNumber: 42 })).toBe("Workout done");
    // Past the goal it's no longer news; the ring still shows it.
    expect(finishHeadline({ ...base, weekCount: 4, weeklyGoal: 3, workoutNumber: 42 })).toBe("Workout done");
  });

  it("subtitle has the routine and the workout number", () => {
    expect(finishSubtitle({ ...base, routineName: "Push", workoutNumber: 42 })).toBe("Push · Workout 42");
    expect(finishSubtitle({ ...base, workoutNumber: 7 })).toBe("Workout 7");
  });

  it("compares with last time only when this workout lifted more", () => {
    expect(comparisonLine({ ...base, volumeKg: 2_180, previousVolumeKg: 2_000, variant: "heavy" })).toBe("+180 kg (+9 %) vs last heavy day");
    expect(comparisonLine({ ...base, volumeKg: 1_500, previousVolumeKg: 1_000, variant: null })).toBe("+500 kg (+50 %) vs last time");
    expect(comparisonLine({ ...base, volumeKg: 10_040, previousVolumeKg: 10_000 })).toBe("+40 kg vs last time");
    expect(comparisonLine({ ...base, volumeKg: 1_000, previousVolumeKg: 1_000 })).toBeNull();
    expect(comparisonLine({ ...base, volumeKg: 900, previousVolumeKg: 1_000 })).toBeNull();
    expect(comparisonLine({ ...base, volumeKg: 900, previousVolumeKg: null })).toBeNull();
    expect(comparisonLine({ ...base, volumeKg: 900, previousVolumeKg: 0 })).toBeNull();
  });

  it("weekly ring fills from before to after this workout", () => {
    expect(weekRing({ ...base, weekCount: 2, weeklyGoal: 4 })).toEqual({ before: 0.25, after: 0.5, label: "2 of 4 this week" });
    expect(weekRing({ ...base, weekCount: 4, weeklyGoal: 3 })).toEqual({ before: 1, after: 1, label: "4 this week, goal 3" });
    expect(weekRing({ ...base })).toBeNull();
  });

  it("formats the duration", () => {
    expect(formatDuration(47.6)).toBe("48 min");
    expect(formatDuration(72)).toBe("1 h 12 min");
  });

  it("never uses shaming words", () => {
    const cases: FinishSummary[] = [
      base,
      { ...base, weekCount: 1, weeklyGoal: 3, workoutNumber: 1 },
      { ...base, weekCount: 3, weeklyGoal: 3, prs: [pr], workoutNumber: 10, routineName: "Legs" },
      { ...base, weekCount: 5, weeklyGoal: 3, volumeKg: 5_000, previousVolumeKg: 4_000, variant: "light" },
    ];
    for (const c of cases) {
      const text = [finishHeadline(c), finishSubtitle(c), comparisonLine(c), weekRing(c)?.label].filter(Boolean).join(" ");
      expect(text).not.toMatch(SHAME);
    }
  });
});

describe("finishPageFacts", () => {
  const U = "u1";
  const SQUAT = "00000000-0000-5000-8000-000000000001";
  let db: LiftlogDB;
  let t = Date.parse("2026-12-14T10:00:00Z"); // a Monday
  const clock = () => new Date((t += 60_000));

  beforeEach(async () => {
    db = new LiftlogDB(`test-${crypto.randomUUID()}`);
    await db.open();
  });

  const complete = async (workoutId: string, kg: number, reps: number) => {
    const [we] = await listWorkoutExercises(db, workoutId);
    const [s] = await listSets(db, we!.id);
    await updateSet(db, s!.id, { weightKg: kg, reps }, clock);
    await toggleSetComplete(db, s!, undefined, clock);
    await finishWorkout(db, workoutId, clock);
  };

  it("compares with the last workout of the same routine and variant, and counts the week", async () => {
    const id = await saveRoutine(db, U, {
      name: "Legs", notes: "", variantsEnabled: true, alternation: "per_session", heavyWeekParity: "even",
      exercises: [{ exerciseId: SQUAT, notes: "", supersetGroup: null, heavy: { sets: 1, reps: 5, weightKg: 100 }, light: { sets: 1, reps: 10, weightKg: 60 } }],
    }, clock);
    await complete((await startRoutineWorkout(db, U, id, "heavy", clock)).id, 100, 5);
    await complete((await startRoutineWorkout(db, U, id, "light", clock)).id, 60, 10);
    const w = await startRoutineWorkout(db, U, id, "heavy", clock);
    await complete(w.id, 110, 5);

    const page = (await finishPageFacts(db, w.id, { beat: [], prs: [] }, 3))!;
    expect(page).toMatchObject({ workoutId: w.id, ready: true, volumeKg: 550, sets: 1, routineName: "Legs", variant: "heavy", workoutNumber: 3, weekCount: 3, weeklyGoal: 3, previousVolumeKg: 500 });
    expect(comparisonLine(page)).toBe("+50 kg (+10 %) vs last heavy day");
    expect(finishHeadline(page)).toBe("Weekly goal reached");
  });

  it("lists the achievements this workout unlocked", async () => {
    const w = await startWorkout(db, U, clock);
    await addExercises(db, w, [SQUAT], clock);
    await complete(w.id, 100, 5);
    const page = (await finishPageFacts(db, w.id, { beat: [], prs: [] }, 3))!;
    expect(page.previousVolumeKg).toBeNull();
    expect(page.workoutNumber).toBe(1);
    expect(page.achievements!.length).toBeGreaterThan(0);
  });
});
