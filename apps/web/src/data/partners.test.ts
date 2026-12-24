import type { Partner, PartnerInviteDetail, TaggedPartner, Workout, WorkoutSet } from "@liftlog/shared";
import { formatNames, formatSets, formatTogether, partnerPrefill, partnerSetValues, workoutPartners } from "@liftlog/shared";
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { addInvitedWorkout, fetchLastSets, formatPartnerValues, lastSetsLines, setWorkoutPartners, syncedFinishedWorkout, withPartners } from "./partners";
import { addExercises, addSet, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updatePartnerSet, updateSet, finishWorkout } from "./workouts";

const ANNA: Partner = { userId: "anna", name: "Anna" };
const BO: Partner = { userId: "bo", name: "Bo" };
const tag = (p: Partner, log = false): TaggedPartner => ({ ...p, log });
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
    await setWorkoutPartners(db, workout.id, [tag(ANNA)]);
    const tagged = (await db.workouts.get(workout.id))! as Workout & { _dirty: number };
    expect(workoutPartners(tagged)).toEqual([tag(ANNA)]);
    expect(tagged._dirty).toBe(1);
    await setWorkoutPartners(db, workout.id, []);
    expect(workoutPartners((await db.workouts.get(workout.id))!)).toEqual([]);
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

describe("partner's last sets", () => {
  it("are fetched once per exercise and kept for the workout", async () => {
    const { urls, fetchFn } = server();
    await fetchLastSets(db, workout, "anna", [SQUAT], fetchFn);
    await fetchLastSets(db, workout, "anna", [SQUAT, BENCH], fetchFn);
    await fetchLastSets(db, workout, "anna", [SQUAT, BENCH], fetchFn);
    expect(urls).toEqual([`/api/partners/anna/last-sets?exercises=${SQUAT}`, `/api/partners/anna/last-sets?exercises=${BENCH}`]);
    expect([...(await lastSetsLines(db, workout, ANNA))]).toEqual([[SQUAT, "Anna last time: 3 × 8 @ 60 kg"]]);
    // Another friend is asked about on their own, and Anna's stay.
    expect((await lastSetsLines(db, workout, BO)).size).toBe(0);
    await fetchLastSets(db, workout, "bo", [SQUAT], fetchFn);
    expect((await lastSetsLines(db, workout, BO)).get(SQUAT)).toBe("Bo last time: 3 × 8 @ 60 kg");
    expect((await lastSetsLines(db, workout, ANNA)).size).toBe(1);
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

  it("fills in last time together, then what they just did, then the user's own numbers", () => {
    const last = [{ ...set(30, 10) }, { ...set(32.5, 8) }];
    const at = (sets: WorkoutSet[], l?: typeof last, previous?: { weightKg: number; reps: number }[]) => [...partnerPrefill(sets, l, previous).values()].map((v) => [v.partnerWeightKg, v.partnerReps, v.same]);
    expect(at([row("w1", { setType: "warmup", weightKg: 20, reps: 12, partnerWeightKg: 15 }), row("w2", { setType: "warmup" }), row("1"), row("2", { partnerWeightKg: 35 }), row("3", { weightKg: 60 })], last)).toEqual([
      [20, 12, true], [15, 12, false], [30, 10, false], [32.5, 8, false], [35, 8, false],
    ]);
    // First time together: the user's numbers, or what theirs stand for, until the friend does something else.
    expect(at([row("1", { weightKg: 60, reps: 8, partnerWeightKg: 60, partnerReps: 8 }), row("2"), row("3", { weightKg: 65, reps: 5, partnerWeightKg: 40 }), row("4", { weightKg: 65 })], undefined, [{ weightKg: 1, reps: 1 }, { weightKg: 62.5, reps: 6 }])).toEqual([
      [60, 8, true], [62.5, 6, true], [65, 5, true], [40, 5, false],
    ]);
  });

  it("only weight and reps are their own, by exercise type", () => {
    const s = row("1", { weightKg: 60, reps: 8, durationSeconds: 45, distanceM: 20, partnerWeightKg: 30, partnerReps: 10 });
    expect(partnerSetValues(s, "weight_reps")).toMatchObject({ weightKg: 30, reps: 10 });
    expect(partnerSetValues(s, "reps_only")).toMatchObject({ weightKg: null, reps: 10 });
    expect(partnerSetValues(s, "weight_distance")).toMatchObject({ weightKg: 30, reps: null, distanceM: 20 });
    expect(partnerSetValues(row("1", { durationSeconds: 45 }), "duration")).toMatchObject({ durationSeconds: 45, weightKg: null });
    expect(partnerSetValues(row("1", { weightKg: 60, reps: 8 }), "weight_reps")).toBeNull();
    expect(formatPartnerValues({ partnerWeightKg: 30, partnerReps: 10, same: false }, "weight_reps")).toBe("30 kg × 10");
    expect(formatPartnerValues({ partnerWeightKg: 30, partnerReps: 10, same: false }, "reps_only")).toBe("10 reps");
    expect(formatPartnerValues({ partnerWeightKg: null, partnerReps: null, same: false }, "weight_reps")).toBe("");
  });

  it("completing a set saves both, with the numbers entered at that moment; another friend starts empty", async () => {
    await setWorkoutPartners(db, workout.id, [tag(ANNA, true)]);
    await addExercises(db, workout, [SQUAT]);
    const [we] = await listWorkoutExercises(db, workout.id);
    await addSet(db, we!);
    const [a, b] = await listSets(db, we!.id);
    await updateSet(db, a!.id, { weightKg: 60, reps: 8 });
    await updatePartnerSet(db, a!.id, "anna", { partnerReps: 12 });
    await toggleSetComplete(db, a!, undefined, undefined, new Map([["anna", { partnerWeightKg: 30, partnerReps: 10, same: false }]]));
    expect(await db.workoutSets.get(a!.id)).toMatchObject({ weightKg: 60, reps: 8, partnerWeightKg: 30, partnerReps: 12 });
    // "Same as the user" follows a weight typed just before the tap, not the one shown when the row was drawn.
    await updateSet(db, b!.id, { weightKg: 65, reps: 8 });
    await toggleSetComplete(db, b!, undefined, undefined, new Map([["anna", { partnerWeightKg: 60, partnerReps: 8, same: true }]]));
    expect(await db.workoutSets.get(b!.id)).toMatchObject({ partnerWeightKg: 65, partnerReps: 8 });

    // Turning the switch off keeps everything; someone else never gets Anna's numbers.
    await setWorkoutPartners(db, workout.id, [tag(ANNA)]);
    expect(await db.workoutSets.get(a!.id)).toMatchObject({ partnerWeightKg: 30, partnerReps: 12 });
    await setWorkoutPartners(db, workout.id, [tag(BO)]);
    expect(await db.workouts.get(workout.id)).toMatchObject({ partnerUserId: "bo", logForPartner: false });
    expect(await db.workoutSets.get(a!.id)).toMatchObject({ weightKg: 60, partnerWeightKg: null, partnerReps: null });
  });
});

describe("several friends (issue #132)", () => {
  const KIM: Partner = { userId: "kim", name: "Kim" };

  it("names them all, at most three", async () => {
    expect(formatNames(["Anna"])).toBe("Anna");
    await setWorkoutPartners(db, workout.id, [tag(ANNA), tag(BO, true)]);
    const w = (await db.workouts.get(workout.id))!;
    expect(w).toMatchObject({ partnerUserId: "anna", partnerName: "Anna", logForPartner: false, morePartners: [{ userId: "bo", name: "Bo", log: true }] });
    expect(withPartners(w)).toBe("with Anna and Bo");
    await setWorkoutPartners(db, workout.id, [tag(ANNA), tag(BO), tag(KIM), { userId: null, name: "Lo", log: false }]);
    expect(withPartners((await db.workouts.get(workout.id))!)).toBe("with Anna, Bo and Kim");
    // A row from before, or from an older app, reads as it always did.
    expect(withPartners({ partnerUserId: "anna", partnerName: "Anna", logForPartner: null })).toBe("with Anna");
    expect(withPartners({ partnerUserId: null, partnerName: null, logForPartner: null })).toBe("");
    // An older app moved Bo to the first place: he isn't there twice.
    expect(workoutPartners({ ...w, partnerUserId: "bo", partnerName: "Bo" })).toHaveLength(1);
  });

  it("keeps everyone's own numbers on a set, also when the first friend is taken out", async () => {
    await setWorkoutPartners(db, workout.id, [tag(ANNA, true), tag(BO, true), tag(KIM)]);
    await addExercises(db, workout, [SQUAT]);
    const [we] = await listWorkoutExercises(db, workout.id);
    const [s] = await listSets(db, we!.id);
    await updateSet(db, s!.id, { weightKg: 100, reps: 5 });
    await updatePartnerSet(db, s!.id, "bo", { partnerWeightKg: 80 });
    await toggleSetComplete(db, s!, undefined, undefined, new Map([
      ["anna", { partnerWeightKg: 40, partnerReps: 10, same: false }],
      ["bo", { partnerWeightKg: 1, partnerReps: 1, same: true }],
    ]));
    expect(await db.workoutSets.get(s!.id)).toMatchObject({ weightKg: 100, partnerWeightKg: 40, partnerReps: 10, morePartnerSets: { bo: { weightKg: 80, reps: 5 } } });

    await setWorkoutPartners(db, workout.id, [tag(BO, true), tag(KIM)]);
    expect(await db.workoutSets.get(s!.id)).toMatchObject({ partnerWeightKg: 80, partnerReps: 5, morePartnerSets: {} });
    await setWorkoutPartners(db, workout.id, [tag(ANNA, true)]);
    expect(await db.workoutSets.get(s!.id)).toMatchObject({ weightKg: 100, partnerWeightKg: null, partnerReps: null, morePartnerSets: {} });
  });
});

describe("adding a workout a friend logged", () => {
  const invite: PartnerInviteDetail = {
    id: ROUTINE, fromName: "Anna", from: ANNA, startedAt: "2026-12-20T10:00:00.000Z", finishedAt: "2026-12-20T11:00:00.000Z", variant: "heavy", routineId: null,
    theirs: { exercises: 2, sets: 1 }, mine: null,
    exercises: [
      { exerciseId: SQUAT, name: "Squat", tracking: "weight_reps", supersetGroup: null, sets: [{ ...set(60, 8), completedAt: "2026-12-20T10:05:00.000Z" }] },
      { exerciseId: BENCH, name: "Bench", tracking: "weight_reps", supersetGroup: null, sets: [] },
    ],
  };

  it("is saved as the user's own, tagged, once the answer is in", async () => {
    const sent: unknown[] = [];
    const id = await addInvitedWorkout(db, "tim", invite, { keep: "both", fetchFn: async (url, init) => (sent.push([url, init?.body]), Response.json({ ok: true })) });
    expect(sent).toEqual([[`/api/partners/invites/${ROUTINE}`, JSON.stringify({ keep: "both" })]]);
    expect(await db.workouts.get(id)).toMatchObject({ userId: "tim", startedAt: invite.startedAt, finishedAt: invite.finishedAt, variant: "heavy", partnerUserId: "anna", partnerName: "Anna", _dirty: 1 });
    const wes = await listWorkoutExercises(db, id);
    expect(wes).toHaveLength(1);
    expect(await listSets(db, wes[0]!.id)).toMatchObject([{ weightKg: 60, reps: 8, completedAt: "2026-12-20T10:05:00.000Z", rpe: null }]);
  });

  it("isn't saved when another device answered first", async () => {
    await expect(addInvitedWorkout(db, "tim", invite, { fetchFn: async () => Response.json({ error: "Already answered" }, { status: 404 }) })).rejects.toThrow();
    expect(await db.workouts.count()).toBe(1);
  });
});
