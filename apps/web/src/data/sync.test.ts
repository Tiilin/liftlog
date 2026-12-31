import "fake-indexeddb/auto";
import { LEGACY_SYNC_TABLES, SYNC_TABLES, type SyncChanges } from "@liftlog/shared";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { saveRoutine, type RoutineDraft } from "./routines";
import { pendingCount, pull, push, syncNow, type FetchLike } from "./sync";
import { addBodyWeight } from "./body-weight";
import { saveTrainingProfile } from "./training-profile";
import { addExercises, finishWorkout, listSets, listWorkoutExercises, startWorkout, toggleSetComplete, updateSet } from "./workouts";

const U = "u1";
const SQUAT = "00000000-0000-5000-8000-000000000001";

/** In-memory server with the same semantics as the API: LWW on updatedAt, cursor by server time. */
function fakeServer({ legacy = false, unknown = [] as string[] } = {}) {
  const rows = new Map<string, { table: string; row: { id: string; updatedAt: string }; syncedAt: number }>();
  let clock = 1_000;
  const fetchFn: FetchLike = async (input, init) => {
    const url = new URL(input, "http://x");
    if (url.pathname === "/api/sync/push") {
      const { changes } = JSON.parse(String(init!.body)) as { changes: SyncChanges };
      let applied = 0;
      for (const table of legacy ? LEGACY_SYNC_TABLES : SYNC_TABLES) {
        for (const row of (changes[table] ?? []) as { id: string; updatedAt: string }[]) {
          const cur = rows.get(row.id);
          if (cur && cur.row.updatedAt >= row.updatedAt) continue;
          rows.set(row.id, { table, row: { ...Object.fromEntries(Object.entries(row).filter(([k]) => !unknown.includes(k))), userId: U } as never, syncedAt: ++clock });
          applied++;
        }
      }
      return Response.json(legacy ? { applied, skipped: 0 } : { applied, skipped: 0, tables: SYNC_TABLES });
    }
    const since = url.searchParams.get("since");
    const sinceN = since ? Date.parse(since) : 0;
    const changes = Object.fromEntries(SYNC_TABLES.map((t) => [t, [] as unknown[]]));
    for (const r of rows.values()) if (r.syncedAt > sinceN) changes[r.table]!.push(r.row);
    return Response.json({ changes, cursor: new Date(clock).toISOString(), more: false });
  };
  return { fetchFn, rows, unknown };
}

let phone: LiftlogDB;
let laptop: LiftlogDB;
let t = Date.parse("2026-12-17T10:00:00Z");
const clock = () => new Date((t += 1000));

beforeEach(async () => {
  phone = new LiftlogDB(`phone-${crypto.randomUUID()}`);
  laptop = new LiftlogDB(`laptop-${crypto.randomUUID()}`);
  await Promise.all([phone.open(), laptop.open()]);
});

async function logOnPhone(kg: number) {
  const w = await startWorkout(phone, U, clock);
  await addExercises(phone, w, [SQUAT], clock);
  const [we] = await listWorkoutExercises(phone, w.id);
  const [s] = await listSets(phone, we!.id);
  await updateSet(phone, s!.id, { weightKg: kg, reps: 5 }, clock);
  await toggleSetComplete(phone, s!, undefined, clock);
  await finishWorkout(phone, w.id, clock);
  return { w, setId: s!.id };
}

describe("sync", () => {
  it("marks local writes dirty, pushes them and clears the flag", async () => {
    const server = fakeServer();
    await logOnPhone(100);
    expect(await pendingCount(phone, U)).toBe(3);
    expect(await push(phone, U, server.fetchFn)).toBe(3);
    expect(await pendingCount(phone, U)).toBe(0);
    expect(server.rows.size).toBe(3);
    // Nothing is sent twice.
    expect(await push(phone, U, server.fetchFn)).toBe(0);
  });

  it("pulls onto a second device without marking rows dirty", async () => {
    const server = fakeServer();
    const { setId } = await logOnPhone(100);
    await syncNow(phone, U, server.fetchFn);
    await syncNow(laptop, U, server.fetchFn);
    expect((await laptop.workoutSets.get(setId))?.weightKg).toBe(100);
    expect(await pendingCount(laptop, U)).toBe(0);
  });

  it("resolves conflicts by last write and keeps unpushed newer local edits", async () => {
    const server = fakeServer();
    const { setId } = await logOnPhone(100);
    await syncNow(phone, U, server.fetchFn);
    await syncNow(laptop, U, server.fetchFn);

    // Laptop edits first, phone edits later: phone's edit wins everywhere.
    await updateSet(laptop, setId, { weightKg: 101 }, clock);
    await updateSet(phone, setId, { weightKg: 102.5 }, clock);
    await syncNow(laptop, U, server.fetchFn);
    await syncNow(phone, U, server.fetchFn);
    await syncNow(laptop, U, server.fetchFn);
    expect((await laptop.workoutSets.get(setId))?.weightKg).toBe(102.5);
    expect((await phone.workoutSets.get(setId))?.weightKg).toBe(102.5);
  });

  it("only pushes rows that belong to the signed-in user", async () => {
    const server = fakeServer();
    const w = await startWorkout(phone, "someone-else", clock);
    expect(await push(phone, U, server.fetchFn)).toBe(0);
    expect(await pendingCount(phone, "someone-else")).toBe(1);
    void w;
  });

  it("syncs body weights, and keeps them dirty for an API that doesn't know the table yet", async () => {
    await addBodyWeight(phone, U, { weightKg: 82.4, measuredAt: "2026-12-17T07:00:00.000Z", notes: null }, clock());
    await logOnPhone(100);

    // An older API (no `tables` in its answer) silently drops body weights: only the workout is cleared.
    const old = fakeServer({ legacy: true });
    await push(phone, U, old.fetchFn);
    expect(old.rows.size).toBe(3);
    expect(await pendingCount(phone, U)).toBe(1);

    const server = fakeServer();
    await push(phone, U, server.fetchFn);
    expect(await pendingCount(phone, U)).toBe(0);
    await pull(laptop, server.fetchFn);
    expect((await laptop.bodyWeights.toArray()).map((r) => r.weightKg)).toEqual([82.4]);
  });

  it("keeps the parts of a session while the API doesn't know about them, and sends them once it does (#217)", async () => {
    const server = fakeServer({ unknown: ["parts", "type", "partId", "session"] });
    const part = { id: "00000000-0000-4000-8000-0000000000a1", kind: "warmup" as const, name: "Warm-up", minutes: 5, items: [] };
    const id = await saveRoutine(phone, U, { name: "Saturday", notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", type: "session", parts: [part], exercises: [] }, clock);
    await syncNow(phone, U, server.fetchFn);
    expect(await phone.routines.get(id)).toMatchObject({ type: "session", parts: [part] });
    expect(await pendingCount(phone, U)).toBe(1);
    server.unknown.length = 0;
    await syncNow(phone, U, server.fetchFn);
    expect(await pendingCount(phone, U)).toBe(0);
    await syncNow(laptop, U, server.fetchFn);
    expect(await laptop.routines.get(id)).toMatchObject({ type: "session", parts: [part] });
  });

  it("keeps the stretching after a workout while the API doesn't know about it (#284)", async () => {
    const server = fakeServer({ unknown: ["stretch"] });
    const id = crypto.randomUUID(), at = clock().toISOString(), stretch = { seconds: 275, names: ["Calf stretch"] };
    await phone.workouts.add({ id, userId: U, routineId: null, variant: null, startedAt: at, finishedAt: at, notes: null, stretch, createdAt: at, updatedAt: at, deletedAt: null });
    await syncNow(phone, U, server.fetchFn);
    expect(await phone.workouts.get(id)).toMatchObject({ stretch });
    server.unknown.length = 0;
    await syncNow(phone, U, server.fetchFn);
    await syncNow(laptop, U, server.fetchFn);
    expect(await laptop.workouts.get(id)).toMatchObject({ stretch });
  });

  it("keeps the plan's place while the API cuts it out, but takes a newer plan without one (#217)", async () => {
    const plan = { sports: ["strength" as const], focus: "muscle" as const, aim: null, yogaAim: null, levels: {}, season: null, days: 3, routines: {} };
    const server = fakeServer();
    await saveTrainingProfile(phone, U, { ...plan, placeId: "none" }, clock());
    await push(phone, U, server.fetchFn);
    const stored = [...server.rows.values()][0]!;
    stored.row = { ...stored.row, profile: plan } as typeof stored.row;
    await pull(phone, server.fetchFn, U);
    expect((await phone.trainingProfiles.toArray())[0]!.profile.placeId).toBe("none");
    expect(await pendingCount(phone, U)).toBe(1);
    await syncNow(phone, U, server.fetchFn);
    await syncNow(laptop, U, server.fetchFn);
    expect((await laptop.trainingProfiles.toArray())[0]!.profile.placeId).toBe("none");
    expect(await pendingCount(phone, U)).toBe(0);

    await saveTrainingProfile(laptop, U, plan, clock());
    await syncNow(laptop, U, server.fetchFn);
    await syncNow(phone, U, server.fetchFn);
    expect((await phone.trainingProfiles.toArray())[0]!.profile.placeId).toBeUndefined();
    expect(await pendingCount(phone, U)).toBe(0);
  });

  it("records errors instead of throwing", async () => {
    await logOnPhone(100);
    await syncNow(phone, U, async () => new Response("down", { status: 503 }));
    expect((await phone.meta.get("sync.lastError"))?.value).toContain("503");
    expect(await pendingCount(phone, U)).toBe(3);
    const server = fakeServer();
    await syncNow(phone, U, server.fetchFn);
    expect(await phone.meta.get("sync.lastError")).toBeUndefined();
    void pull;
  });

  it("a sync asked for while one is running runs again afterwards, so nothing new is missed", async () => {
    const server = fakeServer();
    let pulls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fetchFn: FetchLike = async (input, init) => {
      if (input.startsWith("/api/sync/pull")) {
        pulls++;
        if (pulls === 1) await gate;
      }
      return server.fetchFn(input, init);
    };
    const first = syncNow(phone, U, fetchFn);
    await new Promise((r) => setTimeout(r, 10));
    // Something changed on the server after the running sync started (e.g. a share was accepted).
    const second = syncNow(phone, U, fetchFn);
    const third = syncNow(phone, U, fetchFn);
    release();
    await Promise.all([first, second, third]);
    expect(pulls).toBe(2);
  });

  const routine = (name: string, id?: string): RoutineDraft => ({
    id, name, notes: "", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even",
    exercises: [{ exerciseId: SQUAT, notes: "", supersetGroup: null, heavy: { sets: 3, reps: 5, weightKg: 100 }, light: { sets: 3, reps: 5, weightKg: 75 } }],
  });

  it("pushes an edit that replaces a synced row (#175)", async () => {
    const server = fakeServer();
    const id = await saveRoutine(phone, U, routine("Legs"), clock);
    await syncNow(phone, U, server.fetchFn);
    expect(await pendingCount(phone, U)).toBe(0);
    await saveRoutine(phone, U, routine("Leg day", id), clock);
    await syncNow(phone, U, server.fetchFn);
    await syncNow(laptop, U, server.fetchFn);
    expect((await laptop.routines.toArray()).map((r) => r.name)).toEqual(["Leg day"]);
  });

  it("sends edits that lost their flag in an older version (#175)", async () => {
    const name = `old-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    const table = "id, userId, updatedAt";
    old.version(8).stores({ routines: table, routineExercises: table, routineExerciseTargets: table, exerciseGoals: table });
    await old.table("routines").bulkAdd([{ id: "synced", userId: U, _dirty: 0 }, { id: "lost", userId: U }]);
    old.close();
    const db = new LiftlogDB(name);
    expect((await db.routines.toArray()).map((r) => [r.id, (r as { _dirty?: number })._dirty])).toEqual([["lost", 1], ["synced", 0]]);
  });

  it("moves the first tagged friend in with the others, and sends only those rows (#144)", async () => {
    const name = `old-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(10).stores({ workouts: "id, userId, routineId, startedAt, updatedAt", workoutExercises: "id, workoutId, exerciseId, updatedAt", workoutSets: "id, workoutExerciseId, updatedAt" });
    const row = { userId: U, updatedAt: "2026-12-29T10:00:00.000Z", _dirty: 0 };
    await old.table("workouts").bulkAdd([
      { ...row, id: "both", partnerUserId: "anna", partnerName: "Anna", logForPartner: true, morePartners: [{ userId: "bo", name: "Bo" }] },
      { ...row, id: "none", partnerUserId: null, partnerName: null, logForPartner: null, morePartners: null },
    ]);
    await old.table("workoutExercises").bulkAdd([{ ...row, id: "e1", workoutId: "both" }, { ...row, id: "e2", workoutId: "none" }]);
    await old.table("workoutSets").bulkAdd([
      { ...row, id: "s1", workoutExerciseId: "e1", partnerWeightKg: 30, partnerReps: 10, morePartnerSets: { bo: { weightKg: 50, reps: 8 } } },
      { ...row, id: "s2", workoutExerciseId: "e1", partnerWeightKg: null, partnerReps: null },
      { ...row, id: "s3", workoutExerciseId: "e2", partnerWeightKg: null, partnerReps: null },
    ]);
    old.close();
    const db = new LiftlogDB(name);
    const moved = { updatedAt: "2026-12-29T10:00:00.001Z", _dirty: 1 };
    expect(await db.workouts.toArray()).toMatchObject([{ id: "both", ...moved, morePartners: [{ userId: "anna", name: "Anna", log: true }, { userId: "bo", name: "Bo" }] }, { ...row, id: "none" }]);
    expect(await db.workoutSets.toArray()).toMatchObject([{ id: "s1", ...moved, morePartnerSets: { anna: { weightKg: 30, reps: 10 }, bo: { weightKg: 50, reps: 8 } } }, { ...row, id: "s2" }, { ...row, id: "s3" }]);
  });
});
