import type { Partner, RoutineShare, Workout } from "@liftlog/shared";
import { formatSets, formatTogether } from "@liftlog/shared";
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { fetchLastSets, lastSetsLines, partnerForSets, setWorkoutPartner, syncedFinishedWorkout, taggedPartner } from "./partners";
import { finishWorkout, startWorkout } from "./workouts";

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
