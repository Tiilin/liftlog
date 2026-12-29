import "fake-indexeddb/auto";
import { SYNC_TABLES, type Exercise, type RoutineShare, type SyncChanges } from "@liftlog/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { LiftlogDB } from "./db";
import { copyDraft, endShare, endSharesWithout, incomingShare, listSharedRoutines, routineNameFor, sharesOf } from "./routine-shares";
import { knownFrom, ownParts } from "./routine-kind";
import { getRoutineFull, saveRoutine } from "./routines";
import { pendingCount, pull, push, type FetchLike } from "./sync";

const ME = "anna";
const TIM = "tim";
const R = "cccccccc-0000-4000-8000-000000000001";
const RE = "cccccccc-0000-4000-8000-000000000002";
const T = "cccccccc-0000-4000-8000-000000000003";
const SQUAT = "00000000-0000-5000-8000-000000000001";
const CUSTOM = "cccccccc-0000-4000-8000-0000000000ee";
const ts = { createdAt: "2026-12-17T10:00:00.000Z", updatedAt: "2026-12-17T10:00:00.000Z", deletedAt: null };

const share = (patch: Partial<RoutineShare> = {}): RoutineShare => ({
  id: "dddddddd-0000-4000-8000-000000000001",
  routineId: R,
  routineName: "Push day",
  ownerId: TIM,
  ownerName: "Tim",
  friendId: ME,
  friendName: "Anna",
  createdAt: "2026-12-17T10:00:00.000Z",
  acceptedAt: "2026-12-17T10:05:00.000Z",
  endedAt: null,
  updatedAt: "2026-12-17T10:05:00.000Z",
  ...patch,
});
const custom: Exercise = {
  id: CUSTOM, slug: "tims-press", name: "Tim's press", primaryMuscles: [], secondaryMuscles: [], equipment: null, category: "strength", level: null, force: null,
  mechanic: null, instructions: [], imagePaths: [], trackingType: "weight_reps", isCustom: true, ownerId: TIM, updatedAt: "2026-12-17T10:00:00.000Z", deletedAt: null,
};
const empty = (): SyncChanges => Object.fromEntries(SYNC_TABLES.map((t) => [t, []])) as unknown as SyncChanges;
const routineRows = (): SyncChanges => ({
  ...empty(),
  routines: [{ id: R, userId: TIM, name: "Push day", notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts }],
  routineExercises: [
    { id: RE, userId: TIM, routineId: R, exerciseId: SQUAT, position: 0, restSeconds: 90, notes: "Deep", supersetGroup: null, variant: null, ...ts },
    { id: "cccccccc-0000-4000-8000-000000000004", userId: TIM, routineId: R, exerciseId: CUSTOM, position: 1, restSeconds: null, notes: null, supersetGroup: null, variant: null, ...ts },
  ],
  routineExerciseTargets: [{ id: T, userId: TIM, routineExerciseId: RE, variant: "heavy", targetSets: 3, targetReps: 5, targetWeightKg: 100, targetDurationSeconds: null, targetDistanceM: null, sets: null, ...ts }],
});

/** One pull answer per call, then empty answers. */
function server(pages: { changes?: SyncChanges; shares?: RoutineShare[]; sharedExercises?: Exercise[] }[]) {
  const pushed: SyncChanges[] = [];
  const fetchFn: FetchLike = async (input, init) => {
    const url = new URL(input, "http://x");
    if (url.pathname === "/api/sync/push") {
      pushed.push(JSON.parse(String(init!.body)).changes);
      return Response.json({ applied: 0, skipped: 0, tables: SYNC_TABLES });
    }
    if (url.pathname.startsWith("/api/routine-shares/")) return Response.json({ shares: [share({ endedAt: "2026-12-18T09:00:00.000Z", updatedAt: "2026-12-18T09:00:00.000Z" })] });
    const page = pages.shift() ?? {};
    return Response.json({ changes: page.changes ?? empty(), cursor: "2026-12-18T00:00:00.000Z", more: false, shares: page.shares, sharedExercises: page.sharedExercises });
  };
  return { fetchFn, pushed };
}

let db: LiftlogDB;
beforeEach(async () => {
  db = new LiftlogDB(`shares-${crypto.randomUUID()}`);
  await db.open();
});

describe("shared routines", () => {
  it("a friend's routine arrives through sync, read-only, and is never pushed back", async () => {
    const { fetchFn, pushed } = server([{ changes: routineRows(), shares: [share()], sharedExercises: [custom] }]);
    await pull(db, fetchFn, ME);
    const shared = await listSharedRoutines(db, ME);
    expect(shared.map((s) => [s.full.routine.name, s.share.ownerName])).toEqual([["Push day", "Tim"]]);
    expect(shared[0]!.full.exercises.map((e) => e.re.exerciseId)).toEqual([SQUAT, CUSTOM]);
    expect(await db.exercises.get(CUSTOM)).toMatchObject({ name: "Tim's press" });
    expect(await incomingShare(db, ME, R)).toMatchObject({ ownerName: "Tim" });
    expect(await pendingCount(db, ME)).toBe(0);
    await push(db, ME, fetchFn);
    expect(pushed).toEqual([]);
  });

  it("an ended share removes the routine; old workouts keep its name", async () => {
    const { fetchFn } = server([
      { changes: routineRows(), shares: [share()] },
      { shares: [share({ endedAt: "2026-12-18T09:00:00.000Z", updatedAt: "2026-12-18T09:00:00.000Z" })] },
    ]);
    await pull(db, fetchFn, ME);
    await pull(db, fetchFn, ME);
    expect(await listSharedRoutines(db, ME)).toEqual([]);
    expect(await db.routines.get(R)).toBeUndefined();
    expect(await db.routineExercises.count()).toBe(0);
    expect(await db.routineExerciseTargets.count()).toBe(0);
    expect(await routineNameFor(db, R)).toBe("Push day");
  });

  it("unsubscribing drops the routine at once", async () => {
    const { fetchFn } = server([{ changes: routineRows(), shares: [share()] }]);
    await pull(db, fetchFn, ME);
    await endShare(db, ME, share().id, fetchFn);
    expect(await listSharedRoutines(db, ME)).toEqual([]);
    expect(await db.routines.get(R)).toBeUndefined();
  });

  it("on the owner's devices an ended share never touches the routine", async () => {
    const { fetchFn } = server([{ changes: routineRows(), shares: [share({ endedAt: "2026-12-18T09:00:00.000Z" }), share({ id: "dddddddd-0000-4000-8000-000000000002", friendId: "bo", friendName: "Bo" })] }]);
    await pull(db, fetchFn, TIM);
    expect(await db.routines.get(R)).toMatchObject({ name: "Push day" });
    expect((await sharesOf(db, R, TIM)).map((s) => s.friendName)).toEqual(["Bo"]);
    expect(await listSharedRoutines(db, TIM)).toEqual([]);
  });

  it("Save as my own copy makes an independent routine owned by the user", async () => {
    const { fetchFn } = server([{ changes: routineRows(), shares: [share()] }]);
    await pull(db, fetchFn, ME);
    const draft = copyDraft((await getRoutineFull(db, R))!);
    expect(draft.id).toBeUndefined();
    const id = await saveRoutine(db, ME, draft);
    const copy = (await getRoutineFull(db, id))!;
    expect(copy.routine).toMatchObject({ userId: ME, name: "Push day" });
    expect(copy.exercises.map((e) => [e.re.exerciseId, e.re.userId, e.re.restSeconds, e.re.notes, e.targets.heavy?.targetWeightKg ?? null])).toEqual([
      [SQUAT, ME, 90, "Deep", 100],
      [CUSTOM, ME, null, null, null],
    ]);
    expect(copy.exercises.every((e) => e.re.id !== RE)).toBe(true);
    // The friend's original is unchanged.
    expect((await getRoutineFull(db, R))!.routine.userId).toBe(TIM);
  });

  it("a friend's session comes with its routines, can be copied whole, and takes them along when it ends", async () => {
    const [S, C, A, B] = ["aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002", "aaaaaaaa-0000-4000-8000-000000000003", "aaaaaaaa-0000-4000-8000-000000000004"] as const;
    const base = { userId: TIM, notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts } as const;
    const circuit = { rounds: 3, clock: null, between: 0, moves: [{ exerciseId: SQUAT, name: "Squat", amount: 10, unit: "reps" as const, kg: null }] };
    const rows = routineRows();
    rows.routines.push(
      { id: C, name: "Core", type: "circuit", parts: [{ id: A, kind: "circuit", name: "Core", minutes: null, circuit }], ...base },
      { id: S, name: "Saturday", type: "session", parts: [{ id: A, kind: "strength", name: "Push", minutes: null, routineId: R }, { id: B, kind: "circuit", name: "Core", minutes: null, routineId: C }], ...base },
    );
    // The strength routine is also shared on its own, so it stays when the session ends.
    const own = share({ id: "dddddddd-0000-4000-8000-000000000009" });
    await pull(db, server([{ changes: rows, shares: [share({ routineId: S, routineName: "Saturday" }), own] }]).fetchFn, ME);
    expect((await listSharedRoutines(db, ME)).map((s) => s.full.routine.name)).toEqual(["Push day", "Saturday"]);

    const known = knownFrom((await Promise.all([R, C].map((x) => getRoutineFull(db, x)))).map((f) => f!));
    const copy = ownParts(copyDraft((await getRoutineFull(db, S))!), known);
    expect(copy.parts!.map((p) => [p.kind, p.routineId, p.circuit?.rounds])).toEqual([["strength", null, undefined], ["circuit", null, 3]]);
    expect(copy.exercises.map((e) => [e.exerciseId, e.partId])).toEqual([[SQUAT, A], [CUSTOM, A]]);

    await pull(db, server([{ shares: [share({ routineId: S, routineName: "Saturday", endedAt: "2026-12-18T09:00:00.000Z", updatedAt: "2026-12-18T09:00:00.000Z" })] }]).fetchFn, ME);
    expect((await db.routines.toArray()).map((r) => r.name)).toEqual(["Push day"]);
  });

  it("ends shares with someone who is no longer a friend, and only those", async () => {
    await pull(db, server([{ changes: routineRows(), shares: [share()], sharedExercises: [custom] }]).fetchFn, ME);
    await endSharesWithout(db, ME, [TIM]);
    expect(await listSharedRoutines(db, ME)).toHaveLength(1);
    await endSharesWithout(db, ME, []);
    expect(await listSharedRoutines(db, ME)).toHaveLength(0);
    expect(await db.routines.get(R)).toBeUndefined();
    expect(await routineNameFor(db, R)).toBe("Push day");
  });
});
