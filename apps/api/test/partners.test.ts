import { schema } from "@liftlog/db";
import {
  friendsBadgeResponseSchema,
  friendsResponseSchema,
  lastSetsResponseSchema,
  partnerSessionResponseSchema,
  syncPullResponseSchema,
  type PushPayload,
  type SetType,
  type SyncChanges,
  type Variant,
} from "@liftlog/shared";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getWorkout, listWorkouts } from "../src/mcp/data";
import type { Push } from "../src/push";
import { setup, SQUAT_ID } from "./helpers";

const pushed: { userId: string; payload: PushPayload }[] = [];
const fakePush: Push = { publicKey: null, notify: async (userId, _type, payload) => (pushed.push({ userId, payload }), 1), sendToUser: async () => 0 };

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string, anna: string, bo: string;
let timId: string, annaId: string, boId: string;

const req = (cookie: string, method: string, body?: unknown) => ({
  method,
  headers: { cookie, "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const empty = (): SyncChanges => ({ routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [] });
const settle = () => new Promise((r) => setTimeout(r, 20));
const friends = async (cookie: string) => friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie } })).json());
const badge = async (cookie: string) => friendsBadgeResponseSchema.parse(await (await ctx.app.request("/api/friends/badge", { headers: { cookie } })).json());
const partner = (cookie: string, other: string, method = "POST") => ctx.app.request(`/api/friends/${other}/partner`, req(cookie, method));
const session = async (cookie: string, id: string) => partnerSessionResponseSchema.parse(await (await ctx.app.request(`/api/partners/session?workoutId=${id}`, { headers: { cookie } })).json());
const lastSets = (cookie: string, other: string, query = `exercises=${SQUAT_ID}`) => ctx.app.request(`/api/partners/${other}/last-sets?${query}`, { headers: { cookie } });

async function befriend(a: string, b: string, bEmail: string) {
  await ctx.app.request("/api/friends/requests", req(a, "POST", { email: bEmail }));
  await ctx.app.request(`/api/friends/requests/${(await friends(b)).incoming[0]!.id}/accept`, req(b, "POST"));
}
async function becomePartners() {
  await partner(tim, annaId);
  await partner(anna, timId);
  await settle();
  pushed.length = 0;
}

let n = 0;
const uuid = () => `dddddddd-0000-4000-8000-${String(++n).padStart(12, "0")}`;
interface W {
  id?: string;
  start: string;
  with?: string | null;
  name?: string;
  variant?: Variant | null;
  sets?: [number, number, SetType?][];
  finished?: boolean;
  deleted?: boolean;
  /** Later edits need a newer updatedAt. */
  rev?: number;
}
/** Push one squat workout and return its id. */
async function log(cookie: string, w: W): Promise<string> {
  const id = w.id ?? uuid();
  const at = new Date(w.start).toISOString();
  const updatedAt = new Date(Date.parse(at) + 3600_000 + (w.rev ?? 0) * 1000).toISOString();
  const ts = { userId: "x", createdAt: at, updatedAt, deletedAt: null };
  const we = uuid();
  const res = await ctx.app.request(
    "/api/sync/push",
    req(cookie, "POST", {
      changes: {
        ...empty(),
        workouts: [{ id, routineId: null, variant: w.variant ?? null, startedAt: at, finishedAt: w.finished === false ? null : updatedAt, notes: "secret note", ...(w.with !== undefined ? { partnerUserId: w.with, partnerName: w.name ?? "Buddy" } : {}), ...ts, deletedAt: w.deleted ? updatedAt : null }],
        workoutExercises: w.sets ? [{ id: we, workoutId: id, exerciseId: SQUAT_ID, position: 0, notes: "secret note", supersetGroup: null, ...ts }] : [],
        workoutSets: (w.sets ?? []).map(([weightKg, reps, setType], position) => ({ id: uuid(), workoutExerciseId: we, position, setType: setType ?? "normal", weightKg, reps, durationSeconds: null, distanceM: null, rpe: 9, completedAt: at, ...ts })),
      },
    }),
  );
  expect(res.status).toBe(200);
  await settle();
  return id;
}

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com, bo@example.com", "", () => ({ push: fakePush }));
  tim = (await ctx.signIn("tim@example.com"))!;
  anna = (await ctx.signIn("anna@example.com"))!;
  bo = (await ctx.signIn("bo@example.com"))!;
  const users = await ctx.db.select().from(schema.user);
  const idOf = (email: string) => users.find((u) => u.email === email)!.id;
  timId = idOf("tim@example.com");
  annaId = idOf("anna@example.com");
  boId = idOf("bo@example.com");
}, 30_000);

beforeEach(async () => {
  await ctx.db.delete(schema.workouts);
  await ctx.db.delete(schema.friendships);
  await befriend(tim, anna, "anna@example.com");
  await befriend(tim, bo, "bo@example.com");
  await settle();
  pushed.length = 0;
});

describe("becoming training partners", () => {
  it("takes a yes from both, with a push each way, and shows in the friends list and badge", async () => {
    expect((await partner(tim, annaId)).status).toBe(201);
    await settle();
    expect(pushed).toMatchObject([{ userId: annaId, payload: { title: "tim wants to be training partners", url: "/friends" } }]);
    expect((await friends(tim)).friends.find((f) => f.userId === annaId)).toMatchObject({ partner: "sent" });
    expect((await friends(anna)).friends[0]).toMatchObject({ partner: "received" });
    expect(await badge(anna)).toMatchObject({ partnerRequests: 1, partners: [] });
    expect(await badge(tim)).toMatchObject({ partnerRequests: 0, partners: [] });

    // Asking twice neither accepts for the other person nor pushes again.
    await partner(tim, annaId);
    await settle();
    expect(pushed).toHaveLength(1);
    expect(await badge(tim)).toMatchObject({ partners: [] });
    expect((await lastSets(tim, annaId)).status).toBe(403);

    expect((await partner(anna, timId)).status).toBe(200);
    await settle();
    expect(pushed[1]).toMatchObject({ userId: timId, payload: { title: "You and anna are training partners" } });
    expect((await friends(tim)).friends.find((f) => f.userId === annaId)).toMatchObject({ partner: "partners", workoutsTogether: 0 });
    expect(await badge(anna)).toMatchObject({ partnerRequests: 0, partners: [{ userId: timId, name: "tim" }] });
    // Other friends are unaffected.
    expect((await friends(tim)).friends.find((f) => f.userId === boId)).toMatchObject({ partner: "none" });
  });

  it("is only for friends, and can be declined and asked again", async () => {
    expect((await partner(anna, boId)).status).toBe(403);
    await partner(tim, annaId);
    await partner(anna, timId, "DELETE");
    expect((await friends(tim)).friends.find((f) => f.userId === annaId)).toMatchObject({ partner: "none" });
    expect((await partner(anna, timId)).status).toBe(201);
    expect((await friends(tim)).friends.find((f) => f.userId === annaId)).toMatchObject({ partner: "received" });
  });
});

describe("linked workouts", () => {
  beforeEach(becomePartners);

  it("links two tagged workouts of the same session, with one push to whoever finished first", async () => {
    const start = new Date(Date.now() - 2 * 3600_000).toISOString();
    const a = await log(anna, { start, with: timId, sets: [[60, 10], [100, 10, "warmup"]] });
    expect(pushed).toEqual([]);
    expect(await session(anna, a)).toEqual({ linked: null, suggestion: null });

    const t = await log(tim, { start: new Date(Date.parse(start) + 10 * 60_000).toISOString(), with: annaId, sets: [[100, 10]] });
    expect(pushed).toEqual([{ userId: annaId, payload: { title: "You and tim lifted 1.6 t together", body: "Tap to see your workout", url: `/workouts/${a}`, tag: "partner-session" } }]);
    expect(await session(tim, t)).toEqual({ linked: { userId: annaId, name: "anna", volumeKg: 600 }, suggestion: null });
    expect(await session(anna, a)).toEqual({ linked: { userId: timId, name: "tim", volumeKg: 1000 }, suggestion: null });
    expect((await friends(anna)).friends[0]).toMatchObject({ workoutsTogether: 1 });

    // Later edits and re-tagging never push again.
    await log(tim, { id: t, start: new Date(Date.parse(start) + 10 * 60_000).toISOString(), with: annaId, rev: 1 });
    await log(tim, { id: t, start: new Date(Date.parse(start) + 10 * 60_000).toISOString(), with: null, rev: 2 });
    expect(await session(anna, a)).toEqual({ linked: null, suggestion: null });
    expect((await friends(anna)).friends[0]).toMatchObject({ workoutsTogether: 0 });
    await log(tim, { id: t, start: new Date(Date.parse(start) + 10 * 60_000).toISOString(), with: annaId, rev: 3 });
    expect((await session(anna, a)).linked).toMatchObject({ volumeKg: 1000 });
    expect(pushed).toHaveLength(1);

    // Deleting one side ends the link.
    await log(tim, { id: t, start: new Date(Date.parse(start) + 10 * 60_000).toISOString(), with: annaId, rev: 4, deleted: true });
    expect(await session(anna, a)).toEqual({ linked: null, suggestion: null });
  });

  it("needs both tags, both finished, and starts within 3 hours; the closest start wins", async () => {
    const t = await log(tim, { start: "2026-12-10T12:00:00Z", with: annaId, sets: [[100, 5]] });
    await log(anna, { start: "2026-12-10T15:00:01Z", with: timId, sets: [[50, 5]] });
    await log(anna, { start: "2026-12-10T12:05:00Z", with: timId, sets: [[50, 5]], finished: false });
    await log(anna, { start: "2026-12-10T12:05:00Z", sets: [[50, 5]] });
    await log(anna, { start: "2026-12-10T12:05:00Z", with: boId, sets: [[50, 5]] });
    expect(await session(tim, t)).toEqual({ linked: null, suggestion: null });

    const far = await log(anna, { start: "2026-12-11T10:00:00Z", with: timId, sets: [[10, 1]] });
    const near = await log(anna, { start: "2026-12-11T12:30:00Z", with: timId, sets: [[70, 1]] });
    const t2 = await log(tim, { start: "2026-12-11T12:00:00Z", with: annaId, sets: [[100, 5]] });
    expect((await session(tim, t2)).linked).toMatchObject({ volumeKg: 70 });
    expect((await session(anna, near)).linked).not.toBeNull();
    expect((await session(anna, far)).linked).toBeNull();
    // Days old: linked, but not news.
    expect(pushed).toEqual([]);
  });

  it("suggests the partner when only they tagged the session", async () => {
    const start = new Date(Date.now() - 3600_000).toISOString();
    await log(anna, { start, with: timId, sets: [[60, 10]] });
    const t = await log(tim, { start, sets: [[100, 10]] });
    expect(await session(tim, t)).toEqual({ linked: null, suggestion: { userId: annaId, name: "anna" } });
    // Someone else's workout says nothing.
    expect(await session(bo, t)).toEqual({ linked: null, suggestion: null });
    await log(tim, { id: t, start, with: annaId, rev: 1 });
    expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 600 });
    expect(pushed).toHaveLength(1);
  });

  it("does nothing for friends who aren't partners, and stops when the partnership ends", async () => {
    const start = new Date(Date.now() - 3600_000).toISOString();
    await log(bo, { start, with: timId, sets: [[60, 10]] });
    const t = await log(tim, { start, with: boId, sets: [[100, 10]] });
    expect(await session(tim, t)).toEqual({ linked: null, suggestion: null });
    expect(pushed).toEqual([]);

    await log(anna, { start, with: timId, sets: [[60, 10]] });
    await log(tim, { id: t, start, with: annaId, rev: 1 });
    expect((await session(tim, t)).linked).not.toBeNull();
    await partner(anna, timId, "DELETE");
    expect(await session(tim, t)).toEqual({ linked: null, suggestion: null });
    expect((await lastSets(tim, annaId)).status).toBe(403);
    expect((await friends(tim)).friends.find((f) => f.userId === annaId)).not.toHaveProperty("workoutsTogether");
  });

  it("ends with the friendship", async () => {
    await ctx.app.request(`/api/friends/${annaId}`, req(tim, "DELETE"));
    expect((await lastSets(anna, timId)).status).toBe(403);
    await befriend(tim, anna, "anna@example.com");
    expect((await lastSets(anna, timId)).status).toBe(403);
  });

  it("syncs the tag to the user's devices and shows it in MCP", async () => {
    const t = await log(tim, { start: "2026-12-10T12:00:00Z", with: annaId, name: "Anna", sets: [[100, 5]] });
    const plain = await log(tim, { start: "2026-12-09T12:00:00Z", sets: [[100, 5]] });
    const pulled = syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie: tim } })).json());
    expect(pulled.changes.workouts.find((w) => w.id === t)).toMatchObject({ partnerUserId: annaId, partnerName: "Anna" });
    expect(await getWorkout(ctx.db, timId, t)).toMatchObject({ with: "Anna" });
    expect(await getWorkout(ctx.db, timId, plain)).not.toHaveProperty("with");
    expect((await listWorkouts(ctx.db, timId, { limit: 10 })).map((w) => w.with)).toEqual(["Anna", undefined]);
  });
});

describe("partner's last sets", () => {
  beforeEach(becomePartners);
  const get = async (query?: string) => lastSetsResponseSchema.parse(await (await lastSets(tim, annaId, query)).json()).exercises;

  it("gives the working sets of the latest finished workout with the exercise, and nothing private", async () => {
    expect(await get()).toEqual([]);
    await log(anna, { start: "2026-12-10T12:00:00Z", sets: [[60, 8]] });
    await log(anna, { start: "2026-12-12T12:00:00Z", sets: [[20, 10, "warmup"], [62.5, 8], [62.5, 6]] });
    await log(anna, { start: "2026-12-13T12:00:00Z", sets: [[20, 10, "warmup"]] });
    await log(anna, { start: "2026-12-14T12:00:00Z", sets: [[99, 1]], finished: false });
    await log(anna, { start: "2026-12-15T12:00:00Z", sets: [[98, 1]], deleted: true });
    const res = await (await lastSets(tim, annaId)).text();
    expect(JSON.parse(res)).toEqual({
      exercises: [
        {
          exerciseId: SQUAT_ID,
          tracking: "weight_reps",
          sets: [
            { setType: "normal", weightKg: 62.5, reps: 8, durationSeconds: null, distanceM: null },
            { setType: "normal", weightKg: 62.5, reps: 6, durationSeconds: null, distanceM: null },
          ],
        },
      ],
    });
  });

  it("follows the variant: heavy includes workouts without one, light only light", async () => {
    await log(anna, { start: "2026-12-10T12:00:00Z", variant: "light", sets: [[40, 12]] });
    await log(anna, { start: "2026-12-11T12:00:00Z", variant: "heavy", sets: [[80, 5]] });
    await log(anna, { start: "2026-12-12T12:00:00Z", sets: [[82.5, 5]] });
    const kg = async (v: string) => (await get(`exercises=${SQUAT_ID}${v}`))[0]?.sets[0]?.weightKg;
    expect(await kg("&variant=light")).toBe(40);
    expect(await kg("&variant=heavy")).toBe(82.5);
    expect(await kg("")).toBe(82.5);
  });

  it("checks its input", async () => {
    expect((await lastSets(tim, annaId, "exercises=nope")).status).toBe(400);
    expect((await lastSets(tim, annaId, "")).status).toBe(400);
    expect((await ctx.app.request("/api/partners/session?workoutId=------------------------------------", { headers: { cookie: tim } })).status).toBe(400);
  });
});

describe("logging for both on one phone (issue #111)", () => {
  beforeEach(becomePartners);
  const allow = (cookie: string, other: string, method = "POST") => ctx.app.request(`/api/friends/${other}/partner/logging`, req(cookie, method));
  const pullOf = async (cookie: string) => syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie } })).json());
  const recent = () => new Date(Date.now() - 3600_000).toISOString();

  type Theirs = { kg?: number | null; reps?: number | null; type?: SetType; done?: boolean; seconds?: number };
  /** Tim's workout with 100 kg × 5 sets, and what was entered for the partner on each. */
  function both(theirs: Theirs[], o: { start?: string; with?: string; id?: string; exerciseId?: string; routineId?: string; rev?: number; on?: boolean } = {}): SyncChanges {
    const id = o.id ?? uuid();
    const at = o.start ?? recent();
    const updatedAt = new Date(Date.parse(at) + 3000_000 + (o.rev ?? 0) * 1000).toISOString();
    const ts = { userId: "x", createdAt: at, updatedAt, deletedAt: null };
    const we = uuid();
    return {
      ...empty(),
      workouts: [{ id, routineId: o.routineId ?? null, variant: "heavy", startedAt: at, finishedAt: updatedAt, notes: "secret", partnerUserId: o.with ?? annaId, partnerName: "Anna", logForPartner: o.on ?? true, ...ts }],
      workoutExercises: [{ id: we, workoutId: id, exerciseId: o.exerciseId ?? SQUAT_ID, position: 0, notes: "secret", supersetGroup: null, ...ts }],
      workoutSets: theirs.map((t, position) => ({
        id: uuid(), workoutExerciseId: we, position, setType: t.type ?? "normal", weightKg: 100, reps: 5, durationSeconds: t.seconds ?? null, distanceM: null, rpe: 9,
        completedAt: t.done === false ? null : at, partnerWeightKg: t.kg ?? null, partnerReps: t.reps ?? null, ...ts,
      })),
    };
  }
  async function send(changes: SyncChanges, more?: boolean) {
    const res = await ctx.app.request("/api/sync/push", req(tim, "POST", { changes, more }));
    expect(res.status).toBe(200);
    await settle();
    return changes.workouts[0]?.id ?? "";
  }

  it("needs a permission only the account's owner can give, per direction, and ends with the partnership", async () => {
    const seen = async (cookie: string) => {
      const f = (await friends(cookie)).friends.find((x) => x.partner === "partners")!;
      return [f.mayLogForMe, f.mayLogForThem];
    };
    expect(await seen(tim)).toEqual([false, false]);
    expect((await allow(anna, timId)).status).toBe(200);
    await allow(anna, timId);
    await settle();
    expect(pushed).toMatchObject([{ userId: timId, payload: { title: "You can log workouts for anna" } }]);
    expect(await seen(tim)).toEqual([false, true]);
    expect(await seen(anna)).toEqual([true, false]);
    expect((await badge(tim)).partners).toEqual([{ userId: annaId, name: "anna", canLog: true }]);
    expect((await badge(anna)).partners).toEqual([{ userId: timId, name: "tim", canLog: false }]);
    // The other direction (the friendship's requester gives it).
    await allow(tim, annaId);
    expect(await seen(anna)).toEqual([true, true]);
    await allow(tim, annaId, "DELETE");
    expect(await seen(anna)).toEqual([true, false]);

    expect((await allow(bo, timId)).status).toBe(403);
    await partner(tim, annaId, "DELETE");
    expect((await allow(anna, timId)).status).toBe(403);
    await becomePartners();
    expect(await seen(tim)).toEqual([false, false]);
  });

  it("gives the partner a workout of their own with their numbers, linked, with one push", async () => {
    await allow(anna, timId);
    await settle();
    pushed.length = 0;
    const t = await send(both([{ kg: 20, reps: 12, type: "warmup" }, { kg: 30, reps: 10 }, { kg: 32.5, reps: 8 }, {}, { kg: 50, reps: 1, done: false }]));
    const got = (await pullOf(anna)).changes;
    expect(got.workouts).toHaveLength(1);
    const w = got.workouts[0]!;
    const source = (await pullOf(tim)).changes.workouts.find((x) => x.id === t)!;
    expect(w).toMatchObject({ userId: annaId, variant: "heavy", startedAt: source.startedAt, finishedAt: source.finishedAt, notes: null, partnerUserId: timId, partnerName: "tim", logForPartner: null });
    expect(got.workoutExercises).toMatchObject([{ workoutId: w.id, userId: annaId, exerciseId: SQUAT_ID, position: 0, notes: null }]);
    expect(got.workoutSets.sort((a, b) => a.position - b.position).map((s) => [s.setType, s.weightKg, s.reps, s.rpe, s.userId])).toEqual([
      ["warmup", 20, 12, null, annaId],
      ["normal", 30, 10, null, annaId],
      ["normal", 32.5, 8, null, annaId],
    ]);
    expect(await session(tim, t)).toMatchObject({ linked: { userId: annaId, volumeKg: 560 } });
    expect(await session(anna, w.id)).toMatchObject({ linked: { userId: timId, volumeKg: 1500 } });
    expect(pushed).toEqual([{ userId: annaId, payload: { title: "tim logged your workout together", body: "It's in your history. Tap to see it.", url: `/workouts/${w.id}`, tag: "partner-session" } }]);
  });

  it("happens once: later edits don't follow, and a workout the partner deleted stays deleted", async () => {
    await allow(anna, timId);
    const changes = both([{ kg: 30, reps: 10 }]);
    const t = await send(changes);
    await send(changes);
    const w = (await pullOf(anna)).changes.workouts;
    expect(w).toHaveLength(1);
    await ctx.app.request("/api/sync/push", req(anna, "POST", { changes: { ...empty(), workouts: [{ ...w[0]!, updatedAt: new Date(Date.now() + 1000).toISOString(), deletedAt: new Date().toISOString() }] } }));
    await send({ ...changes, workouts: [{ ...changes.workouts[0]!, updatedAt: new Date(Date.now() + 2000).toISOString() }] });
    expect((await pullOf(anna)).changes.workouts.filter((x) => !x.deletedAt)).toEqual([]);
    expect((await session(tim, t)).linked).toBeNull();
  });

  it("writes nothing without permission, and doesn't save it up for later", async () => {
    const changes = both([{ kg: 30, reps: 10 }]);
    await send(changes);
    await send(both([{ kg: 30, reps: 10 }], { with: boId }));
    await allow(anna, timId);
    await send(changes);
    expect((await pullOf(anna)).changes.workouts).toEqual([]);
    expect((await pullOf(bo)).changes.workouts).toEqual([]);
    // Withdrawn again.
    await allow(anna, timId, "DELETE");
    await send(both([{ kg: 30, reps: 10 }]));
    expect((await pullOf(anna)).changes.workouts).toEqual([]);
    // With permission but the switch off: only a tag.
    await allow(anna, timId);
    await send(both([{ kg: 30, reps: 10 }], { on: false }));
    expect((await pullOf(anna)).changes.workouts).toEqual([]);
  });

  describe("when the partner has a workout of their own from the same time", () => {
    const answer = (cookie: string, id: string, keep: string) => ctx.app.request(`/api/partners/conflicts/${id}`, req(cookie, "POST", { keep }));
    const alive = async () => (await pullOf(anna)).changes.workouts.filter((w) => !w.deletedAt);
    const min = (iso: string, m: number) => new Date(Date.parse(iso) + m * 60_000).toISOString();
    /** Anna's own (4 sets, tagged unless told otherwise) first, then Tim's for her. Tim's lasts 50 min, Anna's an hour. */
    async function clash(offset = -30, tag: string | null = timId) {
      await allow(anna, timId);
      await settle();
      pushed.length = 0;
      const start = recent();
      const own = await log(anna, { start: min(start, offset), with: tag, sets: [[40, 10], [40, 10], [40, 10], [40, 10]] });
      const t = await send(both([{ kg: 30, reps: 10 }], { start }));
      return { own, t };
    }

    it("asks, with one push, and changes nothing until answered", async () => {
      const { own, t } = await clash();
      expect((await alive()).map((w) => w.id)).toEqual([own]);
      expect(pushed).toEqual([{ userId: annaId, payload: { title: "tim logged your workout together", body: "You have one of your own from that time. Tap to choose which to keep.", url: "/friends", tag: "partner-conflict" } }]);
      const { partnerConflicts } = await friends(anna);
      expect(partnerConflicts).toEqual([{ id: t, fromName: "tim", startedAt: expect.any(String), mine: { exercises: 1, sets: 4 }, theirs: { exercises: 1, sets: 1 } }]);
      expect(await badge(anna)).toMatchObject({ partnerConflicts: 1 });
      expect(await session(anna, own)).toMatchObject({ conflictWith: "tim" });
      // Only for her to see and answer.
      expect((await friends(tim)).partnerConflicts).toEqual([]);
      expect((await answer(tim, t, "theirs")).status).toBe(404);
      expect((await answer(anna, t, "nope")).status).toBe(400);
    });

    it("keep mine: theirs is never added, and the two workouts belong together", async () => {
      const { own, t } = await clash();
      expect((await answer(anna, t, "mine")).status).toBe(200);
      expect((await alive()).map((w) => w.id)).toEqual([own]);
      expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 1600 });
      expect((await friends(anna)).partnerConflicts).toEqual([]);
      expect((await answer(anna, t, "both")).status).toBe(404);
      expect(pushed).toHaveLength(1);
    });

    it("use theirs: replaces her own", async () => {
      const { own, t } = await clash();
      await answer(anna, t, "theirs");
      const left = await alive();
      expect(left).toHaveLength(1);
      expect(left[0]!.id).not.toBe(own);
      const { changes } = await pullOf(anna);
      expect(changes.workoutSets.filter((s) => !s.deletedAt)).toMatchObject([{ weightKg: 30, reps: 10 }]);
      expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 300 });
    });

    it("keep both", async () => {
      const { t } = await clash();
      await answer(anna, t, "both");
      expect(await alive()).toHaveLength(2);
      expect(await badge(anna)).toMatchObject({ partnerConflicts: 0 });
    });

    it("asks the same when her own arrives after Tim's", async () => {
      await allow(anna, timId);
      const start = recent();
      const t = await send(both([{ kg: 30, reps: 10 }], { start }));
      const [copy] = await alive();
      expect((await friends(anna)).partnerConflicts).toEqual([]);
      const own = await log(anna, { start: min(start, 5), with: timId, sets: [[40, 10]] });
      expect(await alive()).toHaveLength(2);
      expect((await friends(anna)).partnerConflicts).toHaveLength(1);
      expect(await session(anna, copy!.id)).toMatchObject({ conflictWith: "tim" });
      await answer(anna, t, "mine");
      expect((await alive()).map((w) => w.id)).toEqual([own]);
      expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 400 });
    });

    it("doesn't ask about another workout the same day: earlier and untagged is added as usual", async () => {
      const { own } = await clash(-90, null);
      expect((await friends(anna)).partnerConflicts).toEqual([]);
      expect((await alive()).map((w) => w.id)).toContain(own);
      expect(await alive()).toHaveLength(2);
    });

    it("offers theirs when she deleted her own, and drops the question when Tim deletes his or they stop", async () => {
      const { own, t } = await clash();
      const mine = (await alive())[0]!;
      const deletedAt = new Date(Date.now() + 1000).toISOString();
      await ctx.app.request("/api/sync/push", req(anna, "POST", { changes: { ...empty(), workouts: [{ ...mine, id: own, updatedAt: deletedAt, deletedAt }] } }));
      expect((await friends(anna)).partnerConflicts).toMatchObject([{ id: t, mine: null }]);
      await answer(anna, t, "theirs");
      expect(await alive()).toHaveLength(1);

      await ctx.db.delete(schema.workouts);
      const again = await clash();
      const w = (await pullOf(tim)).changes.workouts.find((x) => x.id === again.t)!;
      await partner(anna, timId, "DELETE");
      expect((await friends(anna)).partnerConflicts).toEqual([]);
      await becomePartners();
      expect((await friends(anna)).partnerConflicts).toHaveLength(1);
      await ctx.app.request("/api/sync/push", req(tim, "POST", { changes: { ...empty(), workouts: [{ ...w, updatedAt: deletedAt, deletedAt }] } }));
      expect((await friends(anna)).partnerConflicts).toEqual([]);
    });
  });

  it("creates nothing when nothing was entered for them", async () => {
    await allow(anna, timId);
    await send(both([{}, {}]));
    expect((await pullOf(anna)).changes.workouts).toEqual([]);
  });

  it("waits for the last part of a push sent in several", async () => {
    await allow(anna, timId);
    const c = both([{ kg: 30, reps: 10 }]);
    await send({ ...empty(), workouts: c.workouts }, true);
    expect((await pullOf(anna)).changes.workouts).toEqual([]);
    await send({ ...c, workouts: [] });
    const got = (await pullOf(anna)).changes;
    expect([got.workouts.length, got.workoutSets.length]).toEqual([1, 1]);
  });

  it("copies time as it is, follows the user's own Log as, and keeps the routine only if the partner has it", async () => {
    await allow(anna, timId);
    const at = "2026-12-01T00:00:00.000Z";
    const ts = { userId: "x", createdAt: at, updatedAt: at, deletedAt: null };
    const routine = uuid();
    const pref = { id: uuid(), exerciseId: SQUAT_ID, trackingType: "duration" as const, ...ts };
    const timed = both([{ seconds: 45 }], { routineId: routine });
    await send({ ...timed, routines: [{ id: routine, name: "Legs", notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts }], exercisePrefs: [pref] });
    const got = (await pullOf(anna)).changes;
    expect(got.workouts).toMatchObject([{ routineId: null }]);
    expect(got.workoutSets).toMatchObject([{ durationSeconds: 45, weightKg: null, reps: null }]);
    await ctx.db.delete(schema.exercisePrefs);

    // Shared and accepted: the partner's workout belongs to the routine too.
    const invited = (await (await ctx.app.request("/api/routine-shares", req(tim, "POST", { routineId: routine, friendIds: [annaId] }))).json()) as { shares: { id: string }[] };
    await ctx.app.request(`/api/routine-shares/${invited.shares[0]!.id}/accept`, req(anna, "POST"));
    await ctx.db.delete(schema.workouts);
    await send(both([{ kg: 30, reps: 10 }], { routineId: routine }));
    expect((await pullOf(anna)).changes.workouts).toMatchObject([{ routineId: routine }]);
  });
});
