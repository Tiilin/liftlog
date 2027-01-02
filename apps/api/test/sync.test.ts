import { schema } from "@liftlog/db";
import { syncPullResponseSchema, type SessionPart, type SyncChanges, type Wod } from "@liftlog/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { setup, SQUAT_ID } from "./helpers";

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let friend: string;

beforeAll(async () => {
  ctx = await setup();
  tim = (await ctx.signIn("tim@example.com"))!;
  friend = (await ctx.signIn("friend@example.com"))!;
}, 30_000);

const W = "aaaaaaaa-0000-4000-8000-000000000001";
const WE = "aaaaaaaa-0000-4000-8000-000000000002";
const S1 = "aaaaaaaa-0000-4000-8000-000000000003";

const WOD: Wod = {
  id: "fran", name: "Fran", format: "time", minutes: null, rounds: 3, scheme: [21, 15, 9], alternate: false, level: "intermediate",
  moves: [{ slug: "Barbell_Thruster", name: "Thrusters", amount: null, unit: "reps", kg: 30 }, { slug: "Band_Assisted_Pull-Up", name: "Band pull-ups", amount: null, unit: "reps", kg: null }],
};

const empty = (): SyncChanges => ({ routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [], wods: [], trainingProfiles: [] });

function workoutChanges(updatedAt: string, weightKg: number): SyncChanges {
  const ts = { userId: "ignored-by-server", createdAt: "2026-12-17T10:00:00.000Z", updatedAt, deletedAt: null };
  return {
    ...empty(),
    workouts: [{ id: W, routineId: null, variant: null, startedAt: "2026-12-17T10:00:00.000Z", finishedAt: "2026-12-17T11:00:00.000Z", notes: null, ...ts }],
    workoutExercises: [{ id: WE, workoutId: W, exerciseId: SQUAT_ID, position: 0, notes: null, supersetGroup: null, ...ts }],
    workoutSets: [{ id: S1, workoutExerciseId: WE, position: 0, setType: "normal", weightKg, reps: 5, durationSeconds: null, distanceM: null, rpe: null, completedAt: "2026-12-17T10:10:00.000Z", ...ts }],
  };
}

const push = (cookie: string, changes: SyncChanges) =>
  ctx.app.request("/api/sync/push", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ changes }) });
const pull = async (cookie: string, since?: string) => {
  const res = await ctx.app.request(`/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ""}`, { headers: { cookie } });
  return syncPullResponseSchema.parse(await res.json());
};

describe("sync", () => {
  it("requires a session", async () => {
    expect((await ctx.app.request("/api/sync/pull")).status).toBe(401);
  });

  it("rejects malformed pushes", async () => {
    const res = await push(tim, { ...empty(), workouts: [{ id: "nope" }] } as unknown as SyncChanges);
    expect(res.status).toBe(400);
  });

  it("pushes, pulls and applies last-write-wins", async () => {
    expect(await (await push(tim, workoutChanges("2026-12-17T11:00:00.000Z", 100))).json()).toMatchObject({ applied: 3, skipped: 0 });

    const first = await pull(tim);
    expect(first.changes.workoutSets.map((s) => s.weightKg)).toEqual([100]);
    // The server forces userId to the session user.
    const [row] = await ctx.db.select().from(schema.workouts);
    expect(row?.userId).not.toBe("ignored-by-server");

    // Older edit loses, newer edit wins.
    expect(await (await push(tim, workoutChanges("2026-12-17T10:30:00.000Z", 90))).json()).toMatchObject({ applied: 0, skipped: 3 });
    await push(tim, workoutChanges("2026-12-17T12:00:00.000Z", 105));
    const later = await pull(tim, first.cursor);
    expect(later.changes.workoutSets.map((s) => s.weightKg)).toEqual([105]);
    expect(later.more).toBe(false);
  });

  it("round-trips exercise notes and supersets, and accepts clients without them", async () => {
    const R = "bbbbbbbb-0000-4000-8000-000000000001";
    const RE = "bbbbbbbb-0000-4000-8000-000000000002";
    const ts = { userId: "x", createdAt: "2026-12-17T10:00:00.000Z", updatedAt: "2026-12-17T10:00:00.000Z", deletedAt: null };
    const routine = { id: R, name: "Arms", notes: "Warm up", variantsEnabled: false, alternation: "weekly" as const, heavyWeekParity: "even" as const, ...ts };
    await push(tim, { ...empty(), routines: [routine], routineExercises: [{ id: RE, routineId: R, exerciseId: SQUAT_ID, position: 0, restSeconds: 30, notes: "Elbows on bench", supersetGroup: 1, variant: "light", ...ts }] });
    const got = (await pull(tim)).changes.routineExercises.find((r) => r.id === RE);
    expect(got).toMatchObject({ notes: "Elbows on bench", supersetGroup: 1, variant: "light" });

    // A client from before this feature omits the fields; the push is still valid.
    const old = { id: RE, routineId: R, exerciseId: SQUAT_ID, position: 0, restSeconds: 30, ...ts, updatedAt: "2026-12-17T11:00:00.000Z" };
    const res = await ctx.app.request("/api/sync/push", {
      method: "POST",
      headers: { cookie: tim, "content-type": "application/json" },
      body: JSON.stringify({ changes: { routineExercises: [old] } }),
    });
    expect(res.status).toBe(200);
  });

  it("syncs body weights and lists its tables in the push answer", async () => {
    const ts = { userId: "x", createdAt: "2026-12-18T07:00:00.000Z", updatedAt: "2026-12-18T07:00:00.000Z", deletedAt: null };
    const entry = { id: "cccccccc-0000-4000-8000-000000000001", measuredAt: "2026-12-18T07:00:00.000Z", weightKg: 82.4, notes: "Morning", ...ts };
    const res = await push(tim, { ...empty(), bodyWeights: [entry] });
    const body = (await res.json()) as { tables?: string[] };
    expect(body).toMatchObject({ applied: 1 });
    expect(body.tables).toContain("bodyWeights");
    const got = (await pull(tim)).changes.bodyWeights;
    expect(got).toEqual([{ ...entry, userId: expect.not.stringMatching(/^x$/) }]);
    expect((await pull(friend)).changes.bodyWeights).toEqual([]);

    // Typos outside 20–400 kg are rejected.
    expect((await push(tim, { ...empty(), bodyWeights: [{ ...entry, weightKg: 824 }] })).status).toBe(400);
  });

  it("never leaks or overwrites another user's rows", async () => {
    expect((await pull(friend)).changes.workouts).toEqual([]);
    const res = await push(friend, workoutChanges("2027-01-01T00:00:00.000Z", 1));
    expect(await res.json()).toMatchObject({ applied: 0 });
    const timRows = await pull(tim);
    expect(timRows.changes.workoutSets[0]?.weightKg).toBe(105);
  });
});

describe("own exercises", () => {
  const OWN = "dddddddd-0000-4000-8000-000000000001";
  const own = (updatedAt: string, more: object = {}) => ({
    id: OWN, name: "Belt squat", primaryMuscles: ["quadriceps"], secondaryMuscles: ["glutes"], equipment: "machine", category: "strength",
    trackingType: "weight_reps", instructions: ["Belt low"], updatedAt, deletedAt: null, ...more,
  });
  const send = (cookie: string, ownExercises: unknown[], changes: SyncChanges = empty()) =>
    ctx.app.request("/api/sync/push", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ changes, ownExercises }) });

  it("arrive with the workout that uses them, private to their owner and without what only the library may set", async () => {
    const changes = workoutChanges("2026-12-20T11:00:00.000Z", 80);
    const id = <T extends { id: string }>(r: T, n: number): T => ({ ...r, id: `dddddddd-0000-4000-8000-00000000010${n}` });
    changes.workouts = changes.workouts.map((w) => id(w, 1));
    changes.workoutExercises = changes.workoutExercises.map((w) => ({ ...id(w, 2), workoutId: changes.workouts[0]!.id, exerciseId: OWN })) as typeof changes.workoutExercises;
    changes.workoutSets = [];
    const before = (await pull(tim)).cursor;
    const res = await send(tim, [own("2026-12-20T10:00:00.000Z", { slug: "Barbell_Squat", imagePaths: ["x.jpg"], ownerId: null, isCustom: false, calisthenics: true })], changes);
    expect(await res.json()).toMatchObject({ applied: 3, skipped: 0, tables: expect.arrayContaining(["ownExercises"]) });

    const [got] = (await pull(tim)).ownExercises!;
    expect(got).toMatchObject({ name: "Belt squat", slug: `own-${OWN}`, imagePaths: [], isCustom: true, calisthenics: false, equipment: "machine", instructions: ["Belt low"] });
    expect(got!.ownerId).toBeTruthy();
    // Pulled by when the server got it: made offline long ago, it still reaches the other phone.
    expect((await pull(tim, before)).ownExercises).toHaveLength(1);
    expect((await pull(friend)).ownExercises).toEqual([]);
    const library = (await (await ctx.app.request("/api/exercises", { headers: { cookie: friend } })).json()) as { exercises: { id: string }[] };
    expect(library.exercises.some((e) => e.id === OWN)).toBe(false);
  });

  it("the last edit wins, and nobody can change someone else's or the library's", async () => {
    expect(await (await send(tim, [own("2026-12-20T09:00:00.000Z", { name: "Older" })])).json()).toMatchObject({ applied: 0, skipped: 1 });
    expect(await (await send(friend, [own("2027-01-01T00:00:00.000Z", { name: "Stolen" })])).json()).toMatchObject({ applied: 0, skipped: 1 });
    expect(await (await send(tim, [own("2027-01-01T00:00:00.000Z", { id: SQUAT_ID, name: "Mine now" })])).json()).toMatchObject({ applied: 0, skipped: 1 });
    expect((await pull(tim)).ownExercises!.map((e) => e.name)).toEqual(["Belt squat"]);
  });

  it("a deleted one still comes along, so a new phone can name it in history", async () => {
    await send(tim, [own("2026-12-21T10:00:00.000Z", { deletedAt: "2026-12-21T10:00:00.000Z" })]);
    expect((await pull(tim)).ownExercises).toMatchObject([{ name: "Belt squat", deletedAt: "2026-12-21T10:00:00.000Z" }]);
  });

  it("don't move the library's version, whatever the phone's clock says", async () => {
    await send(tim, [own("2030-01-01T00:00:00.000Z")]);
    const { version } = (await (await ctx.app.request("/api/exercises", { headers: { cookie: tim } })).json()) as { version: string };
    expect(version < "2030").toBe(true);
  });
});

describe("sync round trip", () => {
  // One full row per synced table (parents first). Typed by table, so a new synced table
  // fails typecheck until it gets a row here, and every column (timestamps included) is checked.
  const ts = { userId: "ignored-by-server", createdAt: "2026-12-18T08:00:00.000Z", updatedAt: "2026-12-18T09:00:00.000Z", deletedAt: null };
  const id = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const PART = "dddddddd-0000-4000-8000-000000000001";
  const parts: SessionPart[] = [
    { id: PART, kind: "strength", name: "Squats", minutes: null, routineId: null },
    { id: "dddddddd-0000-4000-8000-000000000002", kind: "circuit", name: "Core", minutes: null, circuit: { rounds: 3, clock: { work: 40, rest: 20 }, between: 60, moves: [{ exerciseId: SQUAT_ID, name: "Squat", amount: null, unit: "reps", kg: 20 }] } },
    { id: "dddddddd-0000-4000-8000-000000000003", kind: "warmup", name: "Warm-up", minutes: 5, items: [{ slug: null, name: "Easy rowing", amount: 3, unit: "min" }] },
  ];
  const rows: { [K in keyof SyncChanges]: SyncChanges[K][number] } = {
    routines: { id: id(1), name: "Full row", notes: "n", variantsEnabled: true, alternation: "weekly", heavyWeekParity: "odd", placeId: id(10), parts, type: "session", ...ts },
    routineExercises: { id: id(2), routineId: id(1), exerciseId: SQUAT_ID, position: 0, restSeconds: 90, notes: "n", supersetGroup: 1, variant: "heavy", partId: PART, ...ts },
    routineExerciseTargets: { id: id(3), routineExerciseId: id(2), variant: "heavy", targetSets: 3, targetReps: 5, targetWeightKg: 100, targetDurationSeconds: 30, targetDistanceM: 20, sets: [{ setType: "warmup", reps: 8, repsMax: 12, weightKg: 50, durationSeconds: null, distanceM: null }], ...ts },
    workouts: { id: id(4), routineId: id(1), variant: "heavy", startedAt: "2026-12-18T08:00:00.000Z", finishedAt: "2026-12-18T09:00:00.000Z", notes: "n", morePartners: [{ userId: "someone", name: "Anna", log: true }, { userId: "other", name: "Bo", log: true }], garminActivityId: "123", avgHeartRate: 151, climbM: 84, wod: { ...WOD, day: "2026-12-18", result: { seconds: 250, rounds: 0, reps: 0, parts: null, splits: [120, 80, 50] } }, session: { name: "Full row", parts: [{ ...parts[0]!, state: "done", seconds: 1200 }, { ...parts[1]!, state: "skipped" }, { ...parts[2]!, state: "done", ticked: [0] }] }, stretch: { seconds: 275, names: ["Calf stretch", "Glute stretch"] }, placeId: id(10), ...ts },
    workoutExercises: { id: id(5), workoutId: id(4), exerciseId: SQUAT_ID, position: 0, notes: "n", supersetGroup: 1, partId: PART, ...ts },
    workoutSets: { id: id(6), workoutExerciseId: id(5), position: 0, setType: "failure", weightKg: 100, reps: 5, durationSeconds: 30, distanceM: 20, rpe: 9.5, completedAt: "2026-12-18T08:10:00.000Z", morePartnerSets: { someone: { weightKg: 40, reps: 12 }, other: { weightKg: 42.5, reps: null } }, ...ts },
    exercisePrefs: { id: id(7), exerciseId: SQUAT_ID, trackingType: "reps_only", ...ts },
    bodyWeights: { id: id(8), measuredAt: "2026-12-18T07:00:00.000Z", weightKg: 82.4, notes: "n", ...ts },
    exerciseGoals: { id: id(9), exerciseId: SQUAT_ID, pace: "faster", kg: 140, startKg: 127.5, startedAt: "2026-12-18T07:00:00.000Z", reachedAt: "2026-12-18T08:30:00.000Z", ...ts },
    places: { id: id(10), name: "Home", kind: "home", gear: ["barbell", "dumbbells"], dumbbells: [8, 12.5], kettlebells: null, barKg: 17.5, platesKg: [10, 1.25], maxBarKg: 60, ...ts },
    wods: { id: id(11), wod: WOD, ...ts },
    trainingProfiles: { id: id(12), profile: { sports: ["skiing", "strength"], focus: "general", aim: "faster", yogaAim: null, levels: { skiing: "advanced", strength: "beginner" }, season: { from: 11, to: 3 }, days: 5, routines: { "strength/general/2/0": id(1) }, mainByMonth: Array.from({ length: 12 }, (_, m) => (m < 4 ? "skiing" : "strength")), goals: [{ id: id(13), sport: "skiing", distanceM: 90_000, name: "Long ski race", date: "2027-03-07", targetSeconds: null, createdOn: "2026-12-18", startM: 24_500, result: { seconds: null } }] }, ...ts },
  };

  it("every synced table comes back exactly as pushed, timestamps included", async () => {
    const changes = Object.fromEntries(Object.entries(rows).map(([t, r]) => [t, [r]])) as unknown as SyncChanges;
    const res = await push(friend, changes);
    expect(await res.json()).toMatchObject({ applied: Object.keys(rows).length, skipped: 0 });

    const pulled = await pull(friend);
    for (const [table, row] of Object.entries(rows)) {
      const back = (pulled.changes[table as keyof SyncChanges] as { id: string; userId: string }[]).find((r) => r.id === row.id);
      expect(back, table).toEqual({ ...row, userId: expect.any(String) });
      expect(back?.userId, table).not.toBe("ignored-by-server");
    }
  });

  it("an older app that doesn't know about WODs leaves the one on a workout", async () => {
    const { wod, ...older } = { ...rows.workouts, session: undefined };
    await push(friend, { ...empty(), workouts: [{ ...older, notes: "Older app", updatedAt: "2026-12-18T12:00:00.000Z" }] });
    expect((await pull(friend)).changes.workouts.find((w) => w.id === older.id)).toMatchObject({ notes: "Older app", wod });
  });

  it("an older app that doesn't know about sessions leaves the parts of a routine and a workout", async () => {
    const at = "2026-12-18T12:30:00.000Z";
    const { parts, type, ...routine } = rows.routines;
    const { partId, ...re } = rows.routineExercises;
    const { session, ...workout } = rows.workouts;
    const we = { ...rows.workoutExercises, partId: undefined };
    await push(friend, { ...empty(), routines: [{ ...routine, name: "Older app", updatedAt: at }], routineExercises: [{ ...re, updatedAt: at }], workouts: [{ ...workout, updatedAt: at }], workoutExercises: [{ ...we, updatedAt: at }] });
    const { changes } = await pull(friend);
    expect(changes.routines.find((r) => r.id === routine.id)).toMatchObject({ name: "Older app", parts, type });
    expect(changes.routineExercises.find((r) => r.id === re.id)).toMatchObject({ updatedAt: at, partId });
    expect(changes.workouts.find((r) => r.id === workout.id)).toMatchObject({ updatedAt: at, session });
    expect(changes.workoutExercises.find((r) => r.id === we.id)).toMatchObject({ updatedAt: at, partId });
  });

  it("an older app that doesn't know about stretching leaves it (#284)", async () => {
    const { stretch, ...older } = rows.workouts;
    await push(friend, { ...empty(), workouts: [{ ...older, notes: "Before stretching", updatedAt: "2026-12-18T12:45:00.000Z" }] });
    expect((await pull(friend)).changes.workouts.find((w) => w.id === older.id)).toMatchObject({ notes: "Before stretching", stretch });
  });

  it("a WOD called off during a session is gone", async () => {
    await push(friend, { ...empty(), workouts: [{ ...rows.workouts, id: id(20), wod: { ...WOD, day: null, result: null } }] });
    await push(friend, { ...empty(), workouts: [{ ...rows.workouts, id: id(20), wod: null, updatedAt: "2026-12-18T14:00:00.000Z" }] });
    expect((await pull(friend)).changes.workouts.find((w) => w.id === id(20))).toMatchObject({ wod: null, session: rows.workouts.session });
  });

  it("an older app that doesn't know when a goal was reached leaves it", async () => {
    const { reachedAt, ...older } = rows.exerciseGoals;
    await push(friend, { ...empty(), exerciseGoals: [{ ...older, kg: 150, updatedAt: "2026-12-18T12:00:00.000Z" }] });
    expect((await pull(friend)).changes.exerciseGoals.find((g) => g.id === older.id)).toMatchObject({ kg: 150, reachedAt });
  });

  it("an older app that doesn't know about places leaves the place of a routine and a workout", async () => {
    const { placeId, ...older } = rows.routines;
    await push(friend, { ...empty(), routines: [{ ...older, name: "Renamed", updatedAt: "2026-12-18T13:00:00.000Z" }] });
    expect((await pull(friend)).changes.routines.find((r) => r.id === id(1))).toMatchObject({ name: "Renamed", placeId });
    const { placeId: where, ...workout } = rows.workouts;
    await push(friend, { ...empty(), workouts: [{ ...workout, notes: "No places", updatedAt: "2026-12-18T13:00:00.000Z" }] });
    expect((await pull(friend)).changes.workouts.find((w) => w.id === workout.id)).toMatchObject({ notes: "No places", placeId: where });
  });
});
