import { schema } from "@liftlog/db";
import { syncPullResponseSchema, type SyncChanges } from "@liftlog/shared";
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

const empty = (): SyncChanges => ({ routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [] });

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
