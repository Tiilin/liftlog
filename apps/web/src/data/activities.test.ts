import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { makeExercise } from "../test-fixtures";
import { activityExercises, activityOf, ACTIVITIES, clockMs, formatDistance, formatRate, getActivityClock, lastResult, pauseClock, resumeClock, saveActivity, startActivity, workoutActivity } from "./activities";
import { LiftlogDB } from "./db";
import { finishHeadline, finishPageFacts, finishSubtitle } from "./finish-page";
import { bodyPartStats, workoutFacts } from "./profile-stats";
import { getActiveWorkout, startWorkout } from "./workouts";

const U = "u1";
const T = Date.parse("2026-12-26T09:00:00Z");
const MIN = 60_000;
const run = makeExercise({ slug: "Running_Outdoor", name: "Running, Outdoor", category: "cardio", trackingType: "distance_duration", primaryMuscles: ["quadriceps"], secondaryMuscles: [] });
let db: LiftlogDB;

beforeEach(async () => {
  db = new LiftlogDB(`test-${crypto.randomUUID()}`);
  await db.open();
  await db.exercises.add(run);
});

async function logRun(startedAt: number, km: number | null, seconds: number, at = startedAt + seconds * 1000) {
  await startActivity(db, U, run.id, startedAt);
  const workout = (await getActiveWorkout(db, U))!;
  await saveActivity(db, workout, (await workoutActivity(db, workout.id))!, { distanceM: km && km * 1000, durationSeconds: seconds, notes: null }, at);
  return (await db.workouts.get(workout.id))!;
}

describe("activity clock", () => {
  it("counts from timestamps and leaves out pauses", async () => {
    await startActivity(db, U, run.id, T);
    let c = (await getActivityClock(db))!;
    expect(clockMs(c, T + 10 * MIN)).toBe(10 * MIN);
    await pauseClock(db, c, T + 10 * MIN);
    c = (await getActivityClock(db))!;
    expect(clockMs(c, T + 25 * MIN)).toBe(10 * MIN);
    await resumeClock(db, c, T + 25 * MIN);
    c = (await getActivityClock(db))!;
    expect(clockMs(c, T + 30 * MIN)).toBe(15 * MIN);
  });

  it("doesn't start over a workout in progress", async () => {
    const w = await startWorkout(db, U);
    await startActivity(db, U, run.id);
    expect((await getActiveWorkout(db, U))?.id).toBe(w.id);
    expect(await getActivityClock(db)).toBeNull();
    expect(await db.workouts.count()).toBe(1);
  });
});

describe("before the library has been fetched", () => {
  beforeEach(() => db.exercises.clear());

  it("offers and starts the activities the app carries", async () => {
    expect((await activityExercises(db)).map((a) => a.activity.label)).toEqual(["Run", "Mountain bike", "Walk", "Pool swim", "Open water swim", "Cross-country ski", "Roller ski"]);
    const { exercise } = (await activityExercises(db))[0]!;
    await startActivity(db, U, exercise.id, T);
    expect((await workoutActivity(db, (await getActiveWorkout(db, U))!.id))?.activity.label).toBe("Run");
  });

  it("uses the server's row once it is there", async () => {
    const { exercise } = (await activityExercises(db))[0]!;
    await db.exercises.add({ ...exercise, name: "Run outside" });
    await startActivity(db, U, exercise.id, T);
    expect((await activityExercises(db))[0]!.exercise.name).toBe("Run outside");
    expect(await db.exercises.count()).toBe(1);
  });
});

describe("saving an activity", () => {
  it("is a finished workout as long as the time entered", async () => {
    const w = await logRun(T, 8, 2400, T + 60 * MIN);
    expect(w).toMatchObject({ startedAt: new Date(T).toISOString(), finishedAt: new Date(T + 40 * MIN).toISOString() });
    expect((await lastResult(db, U, run.id))).toMatchObject({ distanceM: 8000, durationSeconds: 2400 });
  });

  it("moves the start back rather than ending in the future", async () => {
    const w = await logRun(T, 8, 2400, T + 5 * MIN);
    expect(w).toMatchObject({ startedAt: new Date(T - 35 * MIN).toISOString(), finishedAt: new Date(T + 5 * MIN).toISOString() });
  });

  it("works without a distance", async () => {
    const w = await logRun(T, null, 600);
    expect((await workoutActivity(db, w.id))!.set).toMatchObject({ distanceM: null, durationSeconds: 600 });
  });

  it("counts as a workout but not as leg sets", async () => {
    await logRun(T, 8, 2400);
    const facts = await workoutFacts(db, U);
    expect(facts[0]).toMatchObject({ durationMin: 40, muscleSets: {}, activity: { label: "Run", distance: "8 km" } });
    expect(facts[0]!.exerciseSets).toHaveLength(1); // friends still see which exercise it was
    expect(bodyPartStats(facts, T + 86_400_000, 7).current.legs.total).toBe(0);
  });

  it("gives the finish page distance, time and pace", async () => {
    const w = await logRun(T, 8, 2400);
    const page = (await finishPageFacts(db, w.id, { beat: [], prs: [] }, 3))!;
    expect(page.activity).toEqual({ label: "Run", distance: "8 km", time: "40:00", rate: "5:00 /km", rateLabel: "Pace" });
    expect(page.muscles).toBeUndefined();
    expect(finishHeadline({ ...page, workoutNumber: 7 })).toBe("Run done");
    expect(finishSubtitle(page)).toBe("Run · Workout 1");
  });
});

describe("activityOf", () => {
  const block = { exercise: run, sets: [1] };
  it("is only a workout of its own", () => {
    expect(activityOf({ routineId: null }, [block])?.activity.label).toBe("Run");
    expect(activityOf({ routineId: "r" }, [block])).toBeNull();
    expect(activityOf({ routineId: null }, [block, block])).toBeNull();
    expect(activityOf({ routineId: null }, [{ ...block, sets: [1, 2] }])).toBeNull();
    expect(activityOf({ routineId: null }, [{ exercise: { slug: "Barbell_Squat" }, sets: [1] }])).toBeNull();
  });
});

describe("formatRate", () => {
  const [pace, speed] = [ACTIVITIES[0], ACTIVITIES[2]];
  it("shows pace on foot and speed on a bike", () => {
    expect(formatRate(pace, 9200, 48 * 60 + 30)).toBe("5:16 /km");
    expect(formatRate(pace, 1000, 299.6)).toBe("5:00 /km");
    expect(formatRate(speed, 18_000, 3600)).toBe("18.0 km/h");
  });
  it("shows pace per 100 m and metres for swims", () => {
    const swim = ACTIVITIES.find((a) => a.slug === "Swimming_Pool")!;
    expect(formatRate(swim, 1750, 38 * 60 + 5)).toBe("2:11 /100 m");
    expect(formatDistance(swim, 950)).toBe("950 m");
    expect(formatDistance(pace, 950)).toBe("0.95 km");
  });
  it("is empty without a distance or time", () => {
    expect(formatRate(pace, null, 600)).toBeNull();
    expect(formatRate(pace, 0, 600)).toBeNull();
    expect(formatRate(pace, 1000, 0)).toBeNull();
  });
});
