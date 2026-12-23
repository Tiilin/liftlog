import type { Partner, RoutineShare, Workout, WorkoutSet } from "@liftlog/shared";
import { formatSets, formatTogether, partnerSetValues } from "@liftlog/shared";
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { countMissingPartnerSets, fetchLastSets, formatPartnerValues, lastSetsLines, partnerForSets, partnerPrefill, setWorkoutPartner, syncedFinishedWorkout, taggedPartner } from "./partners";
import { addExercises, addSet, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet, finishWorkout } from "./workouts";

const ANNA: Partner = { userId: "anna", name: "Anna" };
const BO: Partner = { userId: "bo", name: "Bo" };
const SQUAT = "00000000-0000-4000-8000-000000000001";
const BENCH = "00000000-0000-4000-8000-000000000002";
const ROUTINE = "00000000-0000-4000-8000-000000000003";
const set = (weightKg: number, reps: number) => ({ setType: "normal" as const, weightKg, reps, durationSeconds: null, distanceM: null });

let db: LiftlogDB;
let workout: Workout;
let i = 0;
beforeEach(async () => {
  db = new LiftlogDB(`partners-${i++}`);
  workout = await startWorkout(db, "tim");
});

/** Answers with Anna's squats, whatever is asked. */
function server() {
  const urls: string[] = [];
  const fetchFn = async (url: string) => {
    urls.push(url);
    const asked = new URL(url, "http://x").searchParams.get("exercises")!.split(",");
    return Response.json({ exercises: asked.includes(SQUAT) ? [{ exerciseId: SQUAT, tracking: "weight_reps", sets: [set(60, 8), set(60, 8), set(60, 8)] }] : [] });
  };
  return { urls, fetchFn };
}

describe("tagging a partner", () => {
  it("is stored on the user's own workout, marks it for sync, and can be removed", async () => {
    await db.workouts.update(workout.id, { _dirty: 0 } as object);
    await setWorkoutPartner(db, workout.id, ANNA);
    const tagged = (await db.workouts.get(workout.id))! as Workout & { _dirty: number };
    expect(taggedPartner(tagged)).toEqual(ANNA);
    expect(tagged._dirty).toBe(1);
    await setWorkoutPartner(db, workout.id, null);
    expect(taggedPartner((await db.workouts.get(workout.id))!)).toBeNull();
  });

  it("asks about the session only once the finished workout has synced", async () => {
    expect(await syncedFinishedWorkout(db, workout.id)).toBeNull();
    await finishWorkout(db, workout.id);
    await db.workouts.update(workout.id, { finishedAt: workout.startedAt, deletedAt: null });
    expect(await syncedFinishedWorkout(db, workout.id)).toBeNull();
    await db.workouts.update(workout.id, { _dirty: 0 } as object);
    expect((await syncedFinishedWorkout(db, workout.id))?.id).toBe(workout.id);
  });
});

describe("whose sets to show", () => {
  const share = (patch: Partial<RoutineShare>): RoutineShare => ({
    id: crypto.randomUUID(), routineId: ROUTINE, routineName: "Legs", ownerId: "tim", ownerName: "Tim", friendId: "anna", friendName: "Anna",
    createdAt: workout.startedAt, acceptedAt: workout.startedAt, endedAt: null, updatedAt: workout.startedAt, ...patch,
  });

  it("prefers the tagged partner, then the one the routine is shared with in either direction", async () => {
    const w = { ...workout, routineId: ROUTINE };
    expect(await partnerForSets(db, w, [ANNA, BO])).toBeNull();
    await db.routineShares.put(share({}));
    expect(await partnerForSets(db, w, [ANNA, BO])).toEqual(ANNA);
    expect(await partnerForSets(db, { ...w, partnerUserId: "bo", partnerName: "Bo" }, [ANNA, BO])).toEqual(BO);
    await db.routineShares.clear();
    await db.routineShares.put(share({ ownerId: "bo", friendId: "tim" }));
    expect(await partnerForSets(db, w, [ANNA, BO])).toEqual(BO);
  });

  it("shows nobody after a partnership or share has ended", async () => {
    await db.routineShares.put(share({ endedAt: workout.startedAt }));
    expect(await partnerForSets(db, { ...workout, routineId: ROUTINE }, [ANNA])).toBeNull();
    expect(await partnerForSets(db, { ...workout, partnerUserId: "anna", partnerName: "Anna" }, [])).toBeNull();
  });
});

describe("partner's last sets", () => {
  it("are fetched once per exercise and kept for the workout", async () => {
    const { urls, fetchFn } = server();
    await fetchLastSets(db, workout, "anna", [SQUAT], fetchFn);
    await fetchLastSets(db, workout, "anna", [SQUAT, BENCH], fetchFn);
    await fetchLastSets(db, workout, "anna", [SQUAT, BENCH], fetchFn);
    expect(urls).toEqual([`/api/partners/anna/last-sets?exercises=${SQUAT}`, `/api/partners/anna/last-sets?exercises=${BENCH}`]);
    expect([...(await lastSetsLines(db, workout, ANNA))]).toEqual([[SQUAT, "Anna last time: 3 × 8 @ 60 kg"]]);
    // Another partner starts over.
    expect((await lastSetsLines(db, workout, BO)).size).toBe(0);
  });

  it("asks for the workout's variant, and shows nothing when offline", async () => {
    const { urls, fetchFn } = server();
    const light = { ...workout, variant: "light" as const };
    await expect(fetchLastSets(db, light, "anna", [SQUAT], () => Promise.reject(new TypeError("offline")))).rejects.toThrow();
    expect((await lastSetsLines(db, light, ANNA)).size).toBe(0);
    await fetchLastSets(db, light, "anna", [SQUAT], fetchFn);
    expect(urls[0]).toContain("variant=light");
  });
});

describe("formatting", () => {
  it("joins equal sets and lists different ones", () => {
    const s = (weightKg: number | null, reps: number | null, more = {}) => ({ setType: "normal" as const, weightKg, reps, durationSeconds: null, distanceM: null, rpe: null, ...more });
    expect(formatSets([], "weight_reps")).toBe("");
    expect(formatSets([s(60, 8)], "weight_reps")).toBe("60 kg × 8");
    expect(formatSets([s(60, 8), s(60, 8)], "weight_reps")).toBe("2 × 8 @ 60 kg");
    expect(formatSets([s(60, 8), s(62.5, 6)], "weight_reps")).toBe("60 kg × 8, 62.5 kg × 6");
    expect(formatSets([s(null, 12), s(null, 12)], "reps_only")).toBe("2 × 12 reps");
    expect(formatSets([s(80, null, { distanceM: 20 }), s(80, null, { distanceM: 20 })], "weight_distance")).toBe("2 × 20 m @ 80 kg");
    expect(formatSets([s(null, null, { durationSeconds: 45 }), s(null, null, { durationSeconds: 45 })], "duration")).toBe("2 × 45 s");
  });
  it("shows tonnes from 1000 kg", () => {
    expect(formatTogether(12_430)).toBe("12.4 t");
    expect(formatTogether(999.6)).toBe("1 t");
    expect(formatTogether(840)).toBe("840 kg");
  });
});

describe("logging for both", () => {
  const row = (id: string, more: Partial<WorkoutSet> = {}) => ({ id, setType: "normal", weightKg: null, reps: null, durationSeconds: null, distanceM: null, ...more }) as WorkoutSet;

  it("fills in last time's working sets, then what they just did; warm-ups only follow warm-ups", () => {
    const last = [{ ...set(30, 10) }, { ...set(32.5, 8) }];
    const got = partnerPrefill([row("w1", { setType: "warmup", partnerWeightKg: 15, partnerReps: 12 }), row("w2", { setType: "warmup" }), row("1"), row("2", { partnerWeightKg: 35 }), row("3")], last);
    const at = (id: string) => Object.values(got.get(id)!);
    expect(at("w1")).toEqual([null, null]);
    expect(at("w2")).toEqual([15, 12]);
    expect(at("1")).toEqual([30, 10]);
    expect(at("2")).toEqual([32.5, 8]);
    expect(at("3")).toEqual([35, 8]);
    expect(Object.values(partnerPrefill([row("1")], undefined).get("1")!)).toEqual([null, null]);
  });

  it("only weight and reps are their own, by exercise type", () => {
    const s = row("1", { weightKg: 60, reps: 8, durationSeconds: 45, distanceM: 20, partnerWeightKg: 30, partnerReps: 10 });
    expect(partnerSetValues(s, "weight_reps")).toMatchObject({ weightKg: 30, reps: 10 });
    expect(partnerSetValues(s, "reps_only")).toMatchObject({ weightKg: null, reps: 10 });
    expect(partnerSetValues(s, "weight_distance")).toMatchObject({ weightKg: 30, reps: null, distanceM: 20 });
    expect(partnerSetValues(row("1", { durationSeconds: 45 }), "duration")).toMatchObject({ durationSeconds: 45, weightKg: null });
    expect(partnerSetValues(row("1", { weightKg: 60, reps: 8 }), "weight_reps")).toBeNull();
    expect(formatPartnerValues({ partnerWeightKg: 30, partnerReps: 10 }, "weight_reps")).toBe("30 kg × 10");
    expect(formatPartnerValues({ partnerWeightKg: 30, partnerReps: 10 }, "reps_only")).toBe("10 reps");
    expect(formatPartnerValues({ partnerWeightKg: null, partnerReps: null }, "weight_reps")).toBe("");
  });

  it("completing a set saves both; sets without anything for the partner are counted; another partner starts empty", async () => {
    await setWorkoutPartner(db, workout.id, ANNA, { logForPartner: true });
    await addExercises(db, workout, [SQUAT]);
    const [we] = await listWorkoutExercises(db, workout.id);
    await addSet(db, we!);
    const [a, b] = await listSets(db, we!.id);
    await updateSet(db, a!.id, { weightKg: 60, reps: 8, partnerReps: 12 });
    await toggleSetComplete(db, a!, undefined, undefined, { partnerWeightKg: 30, partnerReps: 10 });
    expect(await db.workoutSets.get(a!.id)).toMatchObject({ weightKg: 60, reps: 8, partnerWeightKg: 30, partnerReps: 12 });
    await updateSet(db, b!.id, { weightKg: 60, reps: 8 });
    await toggleSetComplete(db, b!, undefined);
    expect(await countMissingPartnerSets(db, workout)).toBe(1);

    // The same partner again keeps everything; someone else never gets Anna's numbers.
    await setWorkoutPartner(db, workout.id, ANNA);
    expect(await db.workouts.get(workout.id)).toMatchObject({ logForPartner: true });
    await setWorkoutPartner(db, workout.id, BO);
    expect(await db.workouts.get(workout.id)).toMatchObject({ partnerUserId: "bo", logForPartner: null });
    expect(await db.workoutSets.get(a!.id)).toMatchObject({ weightKg: 60, partnerWeightKg: null, partnerReps: null });
  });
});
