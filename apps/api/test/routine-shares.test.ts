import { schema } from "@liftlog/db";
import { friendsBadgeResponseSchema, friendsResponseSchema, routineSharePreviewSchema, routineSharesResponseSchema, syncPullResponseSchema, type PushPayload, type SessionPart, type SyncChanges } from "@liftlog/shared";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { listRoutines, saveRoutine } from "../src/mcp/data";
import { sharedExercisesQuery } from "../src/routine-shares";
import type { Push } from "../src/push";
import { setup, SQUAT_ID } from "./helpers";

const pushed: { userId: string; payload: PushPayload }[] = [];
const fakePush: Push = { publicKey: null, notify: async (userId, _type, payload) => (pushed.push({ userId, payload }), 1), sendToUser: async () => 0 };

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;
let bo: string;
let annaId: string;
let boId: string;

const R = "cccccccc-0000-4000-8000-000000000001";
const RE = "cccccccc-0000-4000-8000-000000000002";
const T = "cccccccc-0000-4000-8000-000000000003";
const CUSTOM = "cccccccc-0000-4000-8000-0000000000ee";

const req = (cookie: string, method: string, body?: unknown) => ({
  method,
  headers: { cookie, "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const empty = (): SyncChanges => ({ routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [], wods: [], trainingProfiles: [] });
const ts = (updatedAt: string) => ({ userId: "x", createdAt: "2026-12-17T10:00:00.000Z", updatedAt, deletedAt: null });
const routineChanges = (name: string, updatedAt: string, weightKg = 100): SyncChanges => ({
  ...empty(),
  routines: [{ id: R, name, notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts(updatedAt) }],
  routineExercises: [{ id: RE, routineId: R, exerciseId: SQUAT_ID, position: 0, restSeconds: null, notes: null, supersetGroup: null, variant: null, ...ts(updatedAt) }],
  routineExerciseTargets: [{ id: T, routineExerciseId: RE, variant: "heavy", targetSets: 3, targetReps: 5, targetWeightKg: weightKg, targetDurationSeconds: null, targetDistanceM: null, sets: null, ...ts(updatedAt) }],
});
const push = (cookie: string, changes: SyncChanges) => ctx.app.request("/api/sync/push", req(cookie, "POST", { changes }));
const pull = async (cookie: string, since?: string) =>
  syncPullResponseSchema.parse(await (await ctx.app.request(`/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ""}`, { headers: { cookie } })).json());
const friends = async (cookie: string) => friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie } })).json());
const badge = async (cookie: string) => friendsBadgeResponseSchema.parse(await (await ctx.app.request("/api/friends/badge", { headers: { cookie } })).json());
const share = (cookie: string, friendIds: string[], routineId = R) => ctx.app.request("/api/routine-shares", req(cookie, "POST", { routineId, friendIds }));
const settle = () => new Promise((r) => setTimeout(r, 20));

async function befriend(a: string, b: string, bEmail: string) {
  await ctx.app.request("/api/friends/requests", req(a, "POST", { email: bEmail }));
  const incoming = (await friends(b)).incoming;
  await ctx.app.request(`/api/friends/requests/${incoming[0]!.id}/accept`, req(b, "POST"));
}

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com, bo@example.com", "", () => ({ push: fakePush }));
  tim = (await ctx.signIn("tim@example.com"))!;
  anna = (await ctx.signIn("anna@example.com"))!;
  bo = (await ctx.signIn("bo@example.com"))!;
  const users = await ctx.db.select().from(schema.user);
  annaId = users.find((u) => u.email === "anna@example.com")!.id;
  boId = users.find((u) => u.email === "bo@example.com")!.id;
  const timId = users.find((u) => u.email === "tim@example.com")!.id;
  await befriend(tim, anna, "anna@example.com");
  await settle();
  pushed.length = 0;
  await push(tim, routineChanges("Push day", "2026-12-17T10:00:00.000Z"));
  // A custom exercise of Tim's (not in the library) used in the routine.
  await ctx.db.insert(schema.exercises).values({ id: CUSTOM, slug: "tims-press", name: "Tim's press", category: "strength", isCustom: true, ownerId: timId });
  await push(tim, {
    ...empty(),
    routineExercises: [{ id: "cccccccc-0000-4000-8000-000000000004", routineId: R, exerciseId: CUSTOM, position: 1, restSeconds: null, notes: null, supersetGroup: null, variant: null, ...ts("2026-12-17T10:00:00.000Z") }],
  });
}, 30_000);

describe("routine sharing", () => {
  it("sends no Date objects as raw query params (postgres.js in prod rejects them; PGlite doesn't)", () => {
    const { params } = sharedExercisesQuery(ctx.db, annaId, new Date("2026-12-19T19:15:15.745Z")).toSQL();
    expect(params.some((p) => p instanceof Date)).toBe(false);
    expect(params).toContain("2026-12-19T19:15:15.745Z");
  });

  it("only shares your own routines, and only with friends", async () => {
    expect((await share(tim, [boId])).status).toBe(403);
    expect((await share(anna, [boId])).status).toBe(404);
    expect((await share(tim, [annaId], "cccccccc-0000-4000-8000-0000000000ff")).status).toBe(404);
    expect((await share(tim, [])).status).toBe(400);
  });

  it("invites the friend with a push; nothing syncs before they accept", async () => {
    const res = await share(tim, [annaId]);
    expect(res.status).toBe(201);
    expect(routineSharesResponseSchema.parse(await res.json()).shares).toMatchObject([{ routineName: "Push day", ownerName: "tim", friendName: "anna", acceptedAt: null, endedAt: null }]);
    await settle();
    expect(pushed).toEqual([{ userId: annaId, payload: { title: "tim shared a routine with you", body: "Push day. Tap to look at it.", url: "/friends/notifications", tag: "routine-share" } }]);
    // Sharing again doesn't re-invite or push again.
    await share(tim, [annaId]);
    await settle();
    expect(pushed).toHaveLength(1);

    expect((await friends(anna)).routineInvites).toMatchObject([{ routineName: "Push day", ownerName: "tim" }]);
    expect(await badge(anna)).toMatchObject({ routineInvites: 1 });
    const before = await pull(anna);
    expect(before.changes.routines).toEqual([]);
    expect(before.shares).toMatchObject([{ routineName: "Push day", acceptedAt: null }]);
    expect(before.sharedExercises).toEqual([]);
  });

  it("the invited friend, and nobody else, can look at the routine before answering", async () => {
    const id = (await friends(anna)).routineInvites![0]!.id;
    const preview = (cookie: string, shareId = id) => ctx.app.request(`/api/routine-shares/${shareId}/preview`, { headers: { cookie } });
    const p = routineSharePreviewSchema.parse(await (await preview(anna)).json());
    expect(p.routine.name).toBe("Push day");
    expect(p.routineExercises.map((e) => e.exerciseId)).toEqual([SQUAT_ID, CUSTOM]);
    expect(p.routineExerciseTargets).toMatchObject([{ routineExerciseId: RE, targetSets: 3, targetWeightKg: 100 }]);
    expect(p.exercises.map((e) => e.name)).toEqual(["Tim's press"]); // library exercises are on the device already
    expect((await preview(tim)).status).toBe(404);
    expect((await preview(bo)).status).toBe(404);
    expect((await preview(anna, "nope")).status).toBe(404);
    // Looking doesn't accept.
    expect((await pull(anna)).changes.routines).toEqual([]);
  });

  it("after accepting, the routine and the owner's custom exercise sync to the friend and follow edits", async () => {
    const cursor = (await pull(anna)).cursor;
    const invite = (await friends(anna)).routineInvites![0]!;
    expect((await ctx.app.request(`/api/routine-shares/${invite.id}/accept`, req(tim, "POST"))).status).toBe(404);
    expect((await ctx.app.request(`/api/routine-shares/${invite.id}/accept`, req(anna, "POST"))).status).toBe(200);
    expect(await badge(anna)).toMatchObject({ routineInvites: 0 });

    // The incremental pull right after accepting brings the whole routine, though it was written earlier.
    const after = await pull(anna, cursor);
    expect(after.changes.routines.map((r) => r.name)).toEqual(["Push day"]);
    expect(after.changes.routineExercises).toHaveLength(2);
    expect(after.changes.routineExerciseTargets.map((t) => t.targetWeightKg)).toEqual([100]);
    expect(after.changes.routines[0]!.userId).not.toBe(annaId);
    expect(after.shares).toMatchObject([{ acceptedAt: expect.any(String), endedAt: null }]);
    expect(after.sharedExercises!.map((e) => e.name)).toEqual(["Tim's press"]);

    // Tim edits; Anna's next pull gets the change.
    await push(tim, routineChanges("Push day A", "2026-12-17T12:00:00.000Z", 110));
    const edited = await pull(anna, after.cursor);
    expect(edited.changes.routines.map((r) => r.name)).toEqual(["Push day A"]);
    expect(edited.changes.routineExerciseTargets.map((t) => t.targetWeightKg)).toEqual([110]);
    // Bo (not shared) sees nothing.
    expect((await pull(bo)).changes.routines).toEqual([]);
  });

  it("the friend can't change the owner's routine or add to it", async () => {
    const res = await push(anna, routineChanges("Hacked", "2026-12-18T12:00:00.000Z", 999));
    expect(await res.json()).toMatchObject({ applied: 0, skipped: 3 });
    const [routine] = await ctx.db.select().from(schema.routines).where(eq(schema.routines.id, R));
    expect(routine!.name).toBe("Push day A");
    const extra = await push(anna, {
      ...empty(),
      routineExercises: [{ id: "cccccccc-0000-4000-8000-000000000009", routineId: R, exerciseId: SQUAT_ID, position: 5, restSeconds: null, notes: null, supersetGroup: null, variant: null, ...ts("2026-12-18T12:00:00.000Z") }],
    });
    expect(await extra.json()).toMatchObject({ applied: 0, skipped: 1 });
  });

  it("the friend can log workouts from it, which the owner never sees", async () => {
    const W = "cccccccc-0000-4000-8000-000000000010";
    const res = await push(anna, {
      ...empty(),
      workouts: [{ id: W, routineId: R, variant: null, startedAt: "2026-12-18T10:00:00.000Z", finishedAt: "2026-12-18T11:00:00.000Z", notes: null, ...ts("2026-12-18T11:00:00.000Z") }],
      workoutExercises: [{ id: "cccccccc-0000-4000-8000-000000000011", workoutId: W, exerciseId: CUSTOM, position: 0, notes: null, supersetGroup: null, ...ts("2026-12-18T11:00:00.000Z") }],
    });
    expect(await res.json()).toMatchObject({ applied: 2, skipped: 0 });
    expect((await pull(tim)).changes.workouts.map((w) => w.id)).not.toContain(W);
  });

  it("MCP lists the shared routine as read-only and refuses to update it", async () => {
    const list = await listRoutines(ctx.db, annaId);
    expect(list).toMatchObject([{ routineId: R, name: "Push day A", sharedBy: "tim", readOnly: true }]);
    expect(list[0]!.exercises.map((e) => e.name)).toEqual(["Barbell Squat", "Tim's press"]);
    await expect(saveRoutine(ctx.db, annaId, { name: "Mine", variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", exercises: [{ exerciseId: SQUAT_ID, heavy: { sets: 3 } }] }, R)).rejects.toThrow(
      "shared by tim",
    );
  });

  it("unsubscribing ends the share; old workouts keep the custom exercise", async () => {
    const cursor = (await pull(anna)).cursor;
    const id = (await pull(anna)).shares![0]!.id;
    expect((await ctx.app.request(`/api/routine-shares/${id}`, req(bo, "DELETE"))).status).toBe(404);
    expect((await ctx.app.request(`/api/routine-shares/${id}`, req(anna, "DELETE"))).status).toBe(200);
    const after = await pull(anna, cursor);
    expect(after.shares).toMatchObject([{ id, endedAt: expect.any(String), routineName: "Push day A" }]);
    // A fresh device gets no routine rows, but still the exercise used in her workout.
    const fresh = await pull(anna);
    expect(fresh.changes.routines).toEqual([]);
    expect(fresh.sharedExercises!.map((e) => e.id)).toEqual([CUSTOM]);
    // The owner sees it ended too.
    expect((await pull(tim)).shares).toMatchObject([{ id, endedAt: expect.any(String) }]);
  });

  it("sharing again sends a new invite; the friend can decline, and the owner can revoke", async () => {
    pushed.length = 0;
    await share(tim, [annaId]);
    await settle();
    expect(pushed).toHaveLength(1);
    let invite = (await friends(anna)).routineInvites![0]!;
    expect((await ctx.app.request(`/api/routine-shares/${invite.id}/decline`, req(anna, "POST"))).status).toBe(200);
    expect((await friends(anna)).routineInvites).toEqual([]);

    await share(tim, [annaId]);
    invite = (await friends(anna)).routineInvites![0]!;
    await ctx.app.request(`/api/routine-shares/${invite.id}/accept`, req(anna, "POST"));
    expect((await pull(anna)).changes.routines).toHaveLength(1);
    expect((await ctx.app.request(`/api/routine-shares/${invite.id}`, req(tim, "DELETE"))).status).toBe(200);
    expect((await pull(anna)).changes.routines).toEqual([]);
  });

  it("removing the friendship ends the share", async () => {
    await share(tim, [annaId]);
    const invite = (await friends(anna)).routineInvites![0]!;
    await ctx.app.request(`/api/routine-shares/${invite.id}/accept`, req(anna, "POST"));
    expect((await pull(anna)).changes.routines).toHaveLength(1);
    await ctx.app.request(`/api/friends/${annaId}`, req(tim, "DELETE"));
    expect((await pull(anna)).changes.routines).toEqual([]);
    expect((await pull(anna)).shares!.every((s) => s.endedAt !== null)).toBe(true);
  });
});

describe("sharing a session", () => {
  const id = (n: number) => `eeeeeeee-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [S, STRENGTH, CIRCUIT, LATER, OWN_MOVE] = [id(1), id(2), id(3), id(4), id(5)] as const;
  const at = "2026-12-19T10:00:00.000Z";
  const base = { notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even" } as const;
  const part = (n: number, kind: SessionPart["kind"], routineId: string): SessionPart => ({ id: id(n), kind, name: "Part", minutes: null, routineId });
  const session = (parts: SessionPart[], updatedAt: string): SyncChanges => ({ ...empty(), routines: [{ id: S, name: "Saturday", ...base, type: "session", parts, ...ts(updatedAt) }] });
  let cursor: string;

  beforeAll(async () => {
    await befriend(tim, anna, "anna@example.com");
    await ctx.db.insert(schema.exercises).values({ id: OWN_MOVE, slug: "tims-crawl", name: "Tim's crawl", category: "strength", isCustom: true, ownerId: (await ctx.db.select().from(schema.user)).find((u) => u.email === "tim@example.com")!.id });
    const strength = (routineId: string, n: number, name: string): Pick<SyncChanges, "routines" | "routineExercises"> => ({
      routines: [{ id: routineId, name, ...base, ...ts(at) }],
      routineExercises: [{ id: id(n), routineId, exerciseId: SQUAT_ID, position: 0, restSeconds: null, notes: null, supersetGroup: null, variant: null, ...ts(at) }],
    });
    const [a, b] = [strength(STRENGTH, 10, "Squat day"), strength(LATER, 11, "Later")];
    const circuit: SessionPart = { id: id(20), kind: "circuit", name: "Core", minutes: null, circuit: { rounds: 3, clock: null, between: 0, moves: [{ exerciseId: OWN_MOVE, name: "Tim's crawl", amount: 10, unit: "reps", kg: null }] } };
    await push(tim, { ...empty(), routines: [...a.routines, ...b.routines, { id: CIRCUIT, name: "Core", ...base, type: "circuit", parts: [circuit], ...ts(at) }], routineExercises: [...a.routineExercises, ...b.routineExercises] });
    await push(tim, session([part(30, "strength", STRENGTH), part(31, "circuit", CIRCUIT)], at));
    cursor = (await pull(anna)).cursor;
    await share(tim, [annaId], S);
  });

  it("shows what its routines hold before it is accepted, and nothing syncs until then", async () => {
    const invite = (await friends(anna)).routineInvites![0]!;
    const res = await ctx.app.request(`/api/routine-shares/${invite.id}/preview`, { headers: { cookie: anna } });
    const preview = routineSharePreviewSchema.parse(await res.json());
    expect(preview.routine).toMatchObject({ name: "Saturday", type: "session" });
    expect(preview.linked!.map((r) => r.name).sort()).toEqual(["Core", "Squat day"]);
    expect(preview.routineExercises).toMatchObject([{ routineId: STRENGTH, exerciseId: SQUAT_ID }]);
    expect((await pull(anna)).changes.routines).toEqual([]);
  });

  it("brings its routines along once accepted, with the owner's own exercises in a circuit", async () => {
    const invite = (await friends(anna)).routineInvites![0]!;
    await ctx.app.request(`/api/routine-shares/${invite.id}/accept`, req(anna, "POST"));
    const got = await pull(anna, cursor);
    expect(got.changes.routines.map((r) => r.name).sort()).toEqual(["Core", "Saturday", "Squat day"]);
    expect(got.changes.routineExercises.map((r) => r.routineId)).toEqual([STRENGTH]);
    expect(got.sharedExercises!.map((e) => e.name)).toContain("Tim's crawl");
    expect(got.shares!.filter((x) => !x.endedAt)).toMatchObject([{ routineId: S }]);
    expect((await pull(bo)).changes.routines).toEqual([]);
  });

  it("an old routine put in later reaches the friend too", async () => {
    // Later than the few seconds every pull sends again.
    const since = new Date(Date.now()).toISOString();
    expect((await pull(anna, since)).changes.routines).toEqual([]);
    await push(tim, session([part(30, "strength", STRENGTH), part(32, "strength", LATER)], "2026-12-20T10:00:00.000Z"));
    const got = await pull(anna, since);
    expect(got.changes.routines.map((r) => r.name)).toEqual(expect.arrayContaining(["Saturday", "Later"]));
    expect(got.changes.routineExercises.map((r) => r.routineId)).toContain(LATER);
    // What was taken out of it isn't shared any more.
    expect((await pull(anna)).changes.routines.map((r) => r.name)).not.toContain("Core");
  });
});
