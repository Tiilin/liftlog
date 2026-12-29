import { schema } from "@liftlog/db";
import {
  friendsBadgeResponseSchema,
  friendsResponseSchema,
  lastSetsResponseSchema,
  partnerInviteDetailSchema,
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
const empty = (): SyncChanges => ({ routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [], wods: [], trainingProfiles: [] });
const settle = () => new Promise((r) => setTimeout(r, 20));
const friends = async (cookie: string) => friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie } })).json());
const badge = async (cookie: string) => friendsBadgeResponseSchema.parse(await (await ctx.app.request("/api/friends/badge", { headers: { cookie } })).json());
const unfriend = (cookie: string, other: string) => ctx.app.request(`/api/friends/${other}`, req(cookie, "DELETE"));
const together = () => pushed.filter((p) => /^You(,| and) /.test(p.payload.title));
const session = async (cookie: string, id: string) => partnerSessionResponseSchema.parse(await (await ctx.app.request(`/api/partners/session?workoutId=${id}`, { headers: { cookie } })).json());
const lastSets = (cookie: string, other: string, query = `exercises=${SQUAT_ID}`) => ctx.app.request(`/api/partners/${other}/last-sets?${query}`, { headers: { cookie } });

async function befriend(a: string, b: string, bEmail: string) {
  await ctx.app.request("/api/friends/requests", req(a, "POST", { email: bEmail }));
  await ctx.app.request(`/api/friends/requests/${(await friends(b)).incoming[0]!.id}/accept`, req(b, "POST"));
}
let n = 0;
const uuid = () => `dddddddd-0000-4000-8000-${String(++n).padStart(12, "0")}`;
interface W {
  id?: string;
  start: string;
  with?: string | null;
  name?: string;
  /** Friends besides `with`. */
  more?: string[];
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
        workouts: [{ id, routineId: null, variant: w.variant ?? null, startedAt: at, finishedAt: w.finished === false ? null : updatedAt, notes: "secret note", morePartners: [...(w.with ? [{ userId: w.with, name: w.name ?? "Buddy" }] : []), ...(w.more ?? []).map((userId) => ({ userId, name: "Buddy" }))], ...ts, deletedAt: w.deleted ? updatedAt : null }],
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

describe("linked workouts", () => {

  it("links two tagged workouts of the same session, with one push to whoever finished first", async () => {
    const start = new Date(Date.now() - 2 * 3600_000).toISOString();
    const a = await log(anna, { start, with: timId, sets: [[60, 10], [100, 10, "warmup"]] });
    expect(together()).toEqual([]);
    expect(await session(anna, a)).toEqual({ linked: null, suggestion: null });

    const t = await log(tim, { start: new Date(Date.parse(start) + 10 * 60_000).toISOString(), with: annaId, sets: [[100, 10]] });
    expect(together()).toEqual([{ userId: annaId, payload: { title: "You and tim lifted 1.6 t together", body: "Tap to see your workout", url: `/workouts/${a}`, tag: "partner-session" } }]);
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
    expect(together()).toHaveLength(1);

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

  it("suggests the friend when only they tagged the session", async () => {
    const start = new Date(Date.now() - 3600_000).toISOString();
    await log(anna, { start, with: timId, sets: [[60, 10]] });
    const t = await log(tim, { start, sets: [[100, 10]] });
    expect(await session(tim, t)).toEqual({ linked: null, suggestion: { userId: annaId, name: "anna" } });
    // Someone else's workout says nothing.
    expect(await session(bo, t)).toEqual({ linked: null, suggestion: null });
    await log(tim, { id: t, start, with: annaId, rev: 1 });
    expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 600 });
    expect(together()).toHaveLength(1);
  });

  it("is only for friends, and ends with the friendship", async () => {
    const start = new Date(Date.now() - 3600_000).toISOString();
    const b = await log(bo, { start, with: annaId, sets: [[60, 10]] });
    const a = await log(anna, { start, with: boId, sets: [[60, 10]] });
    expect(await session(bo, b)).toEqual({ linked: null, suggestion: null });
    expect(pushed).toEqual([]);
    expect((await lastSets(anna, boId)).status).toBe(403);

    const t = await log(tim, { start, with: annaId, sets: [[100, 10]] });
    await log(anna, { id: a, start, with: timId, rev: 1 });
    expect((await session(tim, t)).linked).not.toBeNull();
    await unfriend(anna, timId);
    expect(await session(tim, t)).toEqual({ linked: null, suggestion: null });
    expect((await lastSets(tim, annaId)).status).toBe(403);
  });

  it("shows other friends who the last workout was with, once both have it, and nothing else", async () => {
    const summary = (id: string) => ({
      weekStart: "2026-12-21", weeklyGoal: 3, thisWeek: 1, streak: 1, workoutsThisMonth: 1, totalWorkouts: 1,
      lastWorkout: { id, day: "2026-12-22", label: "Legs" }, achievements: { unlocked: 0, total: 40, recent: [] },
    });
    const start = new Date(Date.now() - 3600_000).toISOString();
    const t = await log(tim, { start, with: annaId, sets: [[100, 10]] });
    await ctx.app.request("/api/profile/summary", req(tim, "PUT", summary(t)));
    const seenBy = async (cookie: string) => (await friends(cookie)).friends.find((f) => f.userId === timId)!;
    expect(await seenBy(bo)).not.toHaveProperty("lastWorkoutWith");
    await log(anna, { start, with: timId, sets: [[60, 10]] });
    expect(await seenBy(bo)).toMatchObject({ lastWorkoutWith: "anna", summary: { lastWorkout: { label: "Legs" } } });
    expect(await seenBy(anna)).toMatchObject({ lastWorkoutWith: "you", workoutsTogether: 1 });
    expect((await lastSets(bo, timId)).status).toBe(200);
    expect(await (await lastSets(bo, timId)).json()).toEqual({ exercises: [] });

    // Anna doesn't share with friends: her name stays out of it, though Anna still sees "you".
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 3, shareProfile: false, shareRecords: true }));
    expect(await seenBy(bo)).not.toHaveProperty("lastWorkoutWith");
    expect(await seenBy(anna)).toMatchObject({ lastWorkoutWith: "you" });
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 3, shareProfile: true, shareRecords: true }));
  });

  it("syncs the tag to the user's devices and shows it in MCP", async () => {
    const t = await log(tim, { start: "2026-12-10T12:00:00Z", with: annaId, name: "Anna", sets: [[100, 5]] });
    const plain = await log(tim, { start: "2026-12-09T12:00:00Z", sets: [[100, 5]] });
    const pulled = syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie: tim } })).json());
    expect(pulled.changes.workouts.find((w) => w.id === t)).toMatchObject({ morePartners: [{ userId: annaId, name: "Anna" }] });
    expect(await getWorkout(ctx.db, timId, t)).toMatchObject({ with: "Anna" });
    expect(await getWorkout(ctx.db, timId, plain)).not.toHaveProperty("with");
    expect((await listWorkouts(ctx.db, timId, { limit: 10 })).map((w) => w.with)).toEqual(["Anna", undefined]);
  });
});

describe("a friend's last sets", () => {
  const get = async (query?: string) => lastSetsResponseSchema.parse(await (await lastSets(tim, annaId, query)).json()).exercises;
  /** Anna's workout done together with Tim, who logged one of his own. */
  async function both(w: Omit<W, "with">) {
    await log(tim, { start: w.start, with: annaId, sets: [[100, 5]] });
    return log(anna, { ...w, with: timId });
  }

  it("gives the working sets of the latest workout together, and nothing from other workouts or private", async () => {
    await log(anna, { start: "2026-12-09T12:00:00Z", sets: [[60, 8]] });
    await log(anna, { start: "2026-12-09T18:00:00Z", with: timId, sets: [[61, 8]] });
    expect(await get()).toEqual([]);
    await both({ start: "2026-12-10T12:00:00Z", sets: [[55, 8]] });
    await both({ start: "2026-12-12T12:00:00Z", sets: [[20, 10, "warmup"], [62.5, 8], [62.5, 6]] });
    await both({ start: "2026-12-13T12:00:00Z", sets: [[20, 10, "warmup"]] });
    await both({ start: "2026-12-15T12:00:00Z", sets: [[98, 1]], deleted: true });
    await log(anna, { start: "2026-12-16T12:00:00Z", sets: [[99, 1]] });
    expect(await (await lastSets(tim, annaId)).json()).toEqual({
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
    await both({ start: "2026-12-10T12:00:00Z", variant: "light", sets: [[40, 12]] });
    await both({ start: "2026-12-11T12:00:00Z", variant: "heavy", sets: [[80, 5]] });
    await both({ start: "2026-12-12T12:00:00Z", sets: [[82.5, 5]] });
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

describe("asking a tagged friend to add the workout (issue #116)", () => {
  const pullOf = async (cookie: string) => syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie } })).json());
  const alive = async (cookie = anna) => (await pullOf(cookie)).changes.workouts.filter((w) => !w.deletedAt);
  const recent = () => new Date(Date.now() - 3600_000).toISOString();
  const min = (iso: string, m: number) => new Date(Date.parse(iso) + m * 60_000).toISOString();
  const answer = (cookie: string, id: string, keep: string) => ctx.app.request(`/api/partners/invites/${id}`, req(cookie, "POST", { keep }));
  const invites = async (cookie = anna) => (await friends(cookie)).workoutInvites!;
  const detail = async (id: string, cookie = anna) => {
    const res = await ctx.app.request(`/api/partners/invites/${id}`, { headers: { cookie } });
    return res.status === 200 ? partnerInviteDetailSchema.parse(await res.json()) : res.status;
  };

  type Theirs = { kg?: number | null; reps?: number | null; type?: SetType; done?: boolean; seconds?: number };
  /** Tim's 50 min workout with 100 kg × 5 sets, and what was entered for the friend on each. */
  function tims(theirs: Theirs[], o: { start?: string; with?: string | null; routineId?: string } = {}): SyncChanges {
    const id = uuid();
    const at = o.start ?? recent();
    const updatedAt = min(at, 50);
    const ts = { userId: "x", createdAt: at, updatedAt, deletedAt: null };
    const we = uuid();
    const friend = o.with === undefined ? annaId : o.with;
    const log = theirs.some((t) => t.reps != null);
    return {
      ...empty(),
      workouts: [{ id, routineId: o.routineId ?? null, variant: "heavy", startedAt: at, finishedAt: updatedAt, notes: "secret", morePartners: friend ? [{ userId: friend, name: "Anna", ...(log ? { log } : {}) }] : [], ...ts }],
      workoutExercises: [{ id: we, workoutId: id, exerciseId: SQUAT_ID, position: 0, notes: "secret", supersetGroup: null, ...ts }],
      workoutSets: theirs.map((t, position) => ({
        id: uuid(), workoutExerciseId: we, position, setType: t.type ?? "normal", weightKg: 100, reps: 5, durationSeconds: t.seconds ?? null, distanceM: null, rpe: 9,
        completedAt: t.done === false ? null : at, morePartnerSets: friend && (t.kg != null || t.reps != null) ? { [friend]: { weightKg: t.kg ?? null, reps: t.reps ?? null } } : {}, ...ts,
      })),
    };
  }
  async function send(changes: SyncChanges, more?: boolean) {
    const res = await ctx.app.request("/api/sync/push", req(tim, "POST", { changes, more }));
    expect(res.status).toBe(200);
    await settle();
    return changes.workouts[0]?.id ?? "";
  }
  /** The same push with a newer workout row. */
  const edit = (c: SyncChanges, patch: object, rev = 1): SyncChanges => ({ ...c, workouts: [{ ...c.workouts[0]!, updatedAt: new Date(Date.now() + rev * 1000).toISOString(), ...patch }] });

  it("asks once, with one push, and saves nothing for the friend", async () => {
    const c = tims([{ kg: 20, reps: 12, type: "warmup" }, { kg: 30, reps: 10 }, { kg: 50, reps: 1, done: false }]);
    const t = await send(c);
    await send(edit(c, {}));
    expect(pushed).toEqual([{ userId: annaId, payload: { title: "tim logged your workout together", body: "Tap to check your sets and add it to your history.", url: `/friends/workouts/${t}`, tag: "partner-invite" } }]);
    expect(await alive()).toEqual([]);
    expect(await invites()).toEqual([{ id: t, fromName: "tim", startedAt: expect.any(String), theirs: { exercises: 1, sets: 2 }, mine: null }]);
    expect(await badge(anna)).toMatchObject({ workoutInvites: 1, partners: [{ userId: timId, name: "tim" }] });
    const got = await detail(t);
    expect(got).toMatchObject({ from: { userId: timId, name: "tim" }, variant: "heavy", exercises: [{ exerciseId: SQUAT_ID, tracking: "weight_reps", sets: [{ setType: "warmup", weightKg: 20, reps: 12 }, { setType: "normal", weightKg: 30, reps: 10 }] }] });
    expect(JSON.stringify(got)).not.toMatch(/secret|rpe/);
    // Nobody else sees or answers it.
    expect(await invites(tim)).toEqual([]);
    expect(await detail(t, bo)).toBe(404);
    expect((await answer(tim, t, "mine")).status).toBe(404);
    expect((await answer(anna, t, "nope")).status).toBe(400);
  });

  it("suggests the user's own numbers the first time, and those from the last workout together after that", async () => {
    const first = await send(tims([{}, {}], { start: "2026-12-10T12:00:00.000Z" }));
    expect((await detail(first)) as object).toMatchObject({ exercises: [{ sets: [{ weightKg: 100, reps: 5 }, { weightKg: 100, reps: 5 }] }] });
    // Days old: a question, but no push.
    expect(pushed).toEqual([]);
    await answer(anna, first, "theirs");
    await log(anna, { start: "2026-12-10T12:00:00.000Z", with: timId, sets: [[42.5, 9]] });
    await log(anna, { start: "2026-12-11T12:00:00.000Z", sets: [[77, 7]] });
    const next = await send(tims([{}, {}, { kg: 45 }]));
    expect((await detail(next)) as object).toMatchObject({ exercises: [{ sets: [{ weightKg: 42.5, reps: 9 }, { weightKg: 42.5, reps: 9 }, { weightKg: 45, reps: 9 }] }] });
  });

  it("yes: the friend's app saves it, both are linked, and it isn't asked again even if they delete it", async () => {
    const c = tims([{ kg: 30, reps: 10 }]);
    const t = await send(c);
    pushed.length = 0;
    expect((await answer(anna, t, "theirs")).status).toBe(200);
    // Another device is too late.
    expect((await answer(anna, t, "theirs")).status).toBe(404);
    expect(await detail(t)).toBe(404);
    const start = c.workouts[0]!.startedAt;
    const copy = await log(anna, { start, with: timId, sets: [[32.5, 10]] });
    expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 325 });
    expect(pushed).toMatchObject([{ userId: timId, payload: { title: "You and anna lifted 825 kg together" } }]);
    await log(anna, { id: copy, start, with: timId, rev: 5, deleted: true });
    await send(edit(c, {}));
    expect(await invites()).toEqual([]);
    expect(await invites(tim)).toEqual([]);
  });

  it("no: nothing is added", async () => {
    const t = await send(tims([{ kg: 30, reps: 10 }]));
    await answer(anna, t, "mine");
    expect(await invites()).toEqual([]);
    expect(await badge(anna)).toMatchObject({ workoutInvites: 0 });
    expect(await alive()).toEqual([]);
    expect((await session(tim, t)).linked).toBeNull();
  });

  it("goes away when the workout is deleted, untagged or the friendship ends; a new tag asks the new friend", async () => {
    const c = tims([{ kg: 30, reps: 10 }]);
    const t = await send(c);
    await send(edit(c, { morePartners: [] }));
    expect(await invites()).toEqual([]);
    await send(edit(c, { morePartners: [{ userId: boId, name: "Bo" }] }, 2));
    expect(await invites()).toEqual([]);
    expect((await invites(bo)).map((x) => x.id)).toEqual([t]);
    await send(edit(c, { morePartners: [{ userId: boId, name: "Bo" }], deletedAt: new Date().toISOString() }, 3));
    expect(await invites(bo)).toEqual([]);

    await send(tims([{ kg: 30, reps: 10 }]));
    expect(await invites()).toHaveLength(1);
    await unfriend(anna, timId);
    expect(await invites()).toEqual([]);
    pushed.length = 0;
    const later = await send(tims([{ kg: 30, reps: 10 }]));
    expect(await detail(later)).toBe(404);
    expect(pushed).toEqual([]);
  });

  it("waits for the last part of a push sent in several, and doesn't disturb a friend who is logging it too", async () => {
    const start = recent();
    await log(anna, { start, with: timId, sets: [[40, 10]], finished: false });
    const c = tims([{}], { start });
    await send({ ...empty(), workouts: c.workouts }, true);
    expect(await invites()).toEqual([]);
    await send({ ...c, workouts: [] });
    expect(await invites()).toHaveLength(1);
    expect(pushed).toEqual([]);
  });

  it("leaves out workouts handled before issue #116", async () => {
    const t = await send(tims([{ kg: 30, reps: 10 }]));
    await ctx.db.update(schema.partnerLoggedWorkouts).set({ askedAt: null });
    expect(await invites()).toEqual([]);
    expect(await detail(t)).toBe(404);
  });

  it("copies time as it is, follows the user's own Log as, and keeps the routine only if the friend has it", async () => {
    const at = "2026-12-01T00:00:00.000Z";
    const ts = { userId: "x", createdAt: at, updatedAt: at, deletedAt: null };
    const routine = uuid();
    const pref = { id: uuid(), exerciseId: SQUAT_ID, trackingType: "duration" as const, ...ts };
    const timed = tims([{ seconds: 45 }], { routineId: routine });
    const t = await send({ ...timed, routines: [{ id: routine, name: "Legs", notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts }], exercisePrefs: [pref] });
    expect(await detail(t)).toMatchObject({ routineId: null, exercises: [{ tracking: "duration", sets: [{ durationSeconds: 45, weightKg: null, reps: null }] }] });
    await ctx.db.delete(schema.exercisePrefs);

    const invited = (await (await ctx.app.request("/api/routine-shares", req(tim, "POST", { routineId: routine, friendIds: [annaId] }))).json()) as { shares: { id: string }[] };
    await ctx.app.request(`/api/routine-shares/${invited.shares[0]!.id}/accept`, req(anna, "POST"));
    expect(await detail(t)).toMatchObject({ routineId: routine });
  });

  describe("several friends in the same workout (issue #132)", () => {
    /** Tim's workout with Anna and Bo, with numbers for each. */
    const group = (o: { start?: string; bo?: { weightKg: number | null; reps: number | null }; log?: boolean } = {}) => {
      const c = tims([{ kg: 30, reps: 10 }], { start: o.start });
      c.workouts[0]!.morePartners!.push({ userId: boId, name: "Bo", ...(o.log === false ? {} : { log: true }) });
      c.workoutSets[0]!.morePartnerSets![boId] = o.bo ?? { weightKg: 50, reps: 8 };
      return c;
    };
    const lifts = async (id: string, cookie: string) => ((await detail(id, cookie)) as { exercises: { sets: { weightKg: number; reps: number }[] }[] }).exercises[0]!.sets.map((s) => [s.weightKg, s.reps]);

    it("asks each friend with their own numbers, and each answers on their own", async () => {
      const t = await send(group());
      expect(pushed.map((p) => p.userId).sort()).toEqual([annaId, boId].sort());
      expect(await lifts(t, anna)).toEqual([[30, 10]]);
      expect(await lifts(t, bo)).toEqual([[50, 8]]);
      await answer(anna, t, "mine");
      expect(await invites()).toEqual([]);
      expect(await invites(bo)).toHaveLength(1);
    });

    it("names the others, as a friend to tag only between friends", async () => {
      const t = await send(group());
      // Anna and Bo don't know each other: a name, and nothing that identifies the account.
      expect(await detail(t)).toMatchObject({ from: { userId: timId }, others: [{ userId: null, name: "Bo" }] });
      expect(JSON.stringify(await detail(t))).not.toContain(boId);
      await befriend(anna, bo, "bo@example.com");
      expect(await detail(t)).toMatchObject({ others: [{ userId: boId, name: "bo" }] });
      expect((await invites())[0]).toMatchObject({ others: [{ userId: boId, name: "bo" }] });
    });

    it("asks only the friend who was added later", async () => {
      const c = tims([{ kg: 30, reps: 10 }]);
      const t = await send(c);
      pushed.length = 0;
      await send(edit(c, { morePartners: [...c.workouts[0]!.morePartners!, { userId: boId, name: "Bo" }] }));
      expect(pushed.map((p) => p.userId)).toEqual([boId]);
      expect((await invites(bo)).map((x) => x.id)).toEqual([t]);
      // Taking Anna out closes hers and leaves Bo's.
      await send(edit(c, { morePartners: [{ userId: boId, name: "Bo" }] }, 2));
      expect(await invites()).toEqual([]);
      expect(await invites(bo)).toHaveLength(1);
    });

    it("gives one total for everyone who has it, also between people who aren't friends", async () => {
      const c = group();
      const t = await send(c);
      const start = c.workouts[0]!.startedAt;
      pushed.length = 0;
      await answer(anna, t, "theirs");
      const a = await log(anna, { start, with: timId, sets: [[30, 10]] });
      expect(together()).toMatchObject([{ userId: timId, payload: { title: "You and anna lifted 800 kg together" } }]);
      await answer(bo, t, "theirs");
      const b = await log(bo, { start, with: timId, sets: [[50, 8]] });
      expect(together().slice(1)).toMatchObject([{ userId: timId, payload: { title: "You, anna and bo lifted 1.2 t together" } }]);
      expect((await session(tim, t)).linked).toEqual({ userId: annaId, name: "anna and bo", names: ["anna", "bo"], volumeKg: 700 });
      expect((await session(anna, a)).linked).toEqual({ userId: timId, name: "tim and bo", names: ["tim", "bo"], volumeKg: 900 });
      expect((await session(bo, b)).linked).toMatchObject({ names: ["tim", "anna"], volumeKg: 800 });
      // The sets stay between friends.
      expect((await lastSets(anna, boId)).status).toBe(403);
      expect(await (await lastSets(tim, boId)).json()).toMatchObject({ exercises: [{ sets: [{ weightKg: 50, reps: 8 }] }] });
      // A friendship that ends takes the rest of the group's total with it.
      await unfriend(tim, boId);
      expect((await session(anna, a)).linked).toEqual({ userId: timId, name: "tim", volumeKg: 500 });
    });

    it("doesn't ask Bo again when Anna adds Tim's workout and tags him too", async () => {
      await befriend(anna, bo, "bo@example.com");
      const c = group();
      const t = await send(c);
      const start = c.workouts[0]!.startedAt;
      await answer(anna, t, "theirs");
      pushed.length = 0;
      const a = await log(anna, { start, with: timId, more: [boId], sets: [[30, 10]] });
      expect(pushed.map((p) => p.userId)).toEqual([timId]);
      expect((await invites(bo)).map((x) => x.id)).toEqual([t]);
      await answer(bo, t, "theirs");
      const b = await log(bo, { start, with: timId, more: [annaId], sets: [[50, 8]] });
      expect(together().slice(1).map((p) => p.userId).sort()).toEqual([annaId, timId].sort());
      for (const [cookie, id] of [[tim, t], [anna, a], [bo, b]] as const) expect((await session(cookie, id)).linked?.names).toHaveLength(2);
      expect((await friends(anna)).friends.map((f) => f.workoutsTogether)).toEqual([1, 1]);
    });

    it("shows other friends the names of those who have added it", async () => {
      await befriend(anna, bo, "bo@example.com");
      const c = group();
      const t = await send(c);
      const start = c.workouts[0]!.startedAt;
      await ctx.app.request("/api/profile/summary", req(tim, "PUT", {
        weekStart: "2026-12-21", weeklyGoal: 3, thisWeek: 1, streak: 1, workoutsThisMonth: 1, totalWorkouts: 1,
        lastWorkout: { id: t, day: "2026-12-22", label: "Legs" }, achievements: { unlocked: 0, total: 40, recent: [] },
      }));
      const seenBy = async (cookie: string) => (await friends(cookie)).friends.find((f) => f.userId === timId)!.lastWorkoutWith;
      expect(await seenBy(anna)).toBeUndefined();
      await log(bo, { start, with: timId, sets: [[50, 8]] });
      expect(await seenBy(anna)).toBe("bo");
      await log(anna, { start, with: timId, sets: [[30, 10]] });
      expect(await seenBy(anna)).toBe("you and bo");
      expect(await seenBy(bo)).toBe("you and anna");
    });

    it("keeps the friends when a push leaves them out; an empty list clears them", async () => {
      const c = group();
      const t = await send(c);
      const oldSet = c.workoutSets[0]!;
      const later = new Date(Date.now() + 5000).toISOString();
      // Left out of the JSON.
      await send({ ...c, workouts: [{ ...c.workouts[0]!, morePartners: undefined, notes: "edited", updatedAt: later }], workoutSets: [{ ...oldSet, morePartnerSets: undefined, updatedAt: later }] });
      const pulled = (await pullOf(tim)).changes;
      expect(pulled.workouts.find((w) => w.id === t)).toMatchObject({ notes: "edited", morePartners: [{ userId: annaId, name: "Anna", log: true }, { userId: boId, name: "Bo", log: true }] });
      expect(pulled.workoutSets.find((s) => s.id === oldSet.id)).toMatchObject({ morePartnerSets: { [annaId]: { weightKg: 30, reps: 10 }, [boId]: { weightKg: 50, reps: 8 } } });
      expect(await getWorkout(ctx.db, timId, t)).toMatchObject({ with: "Anna and Bo" });
      await send(edit(c, { morePartners: [] }, 10));
      expect(await getWorkout(ctx.db, timId, t)).not.toHaveProperty("with", "Anna and Bo");
    });

    it("keep mine adds the group to a workout of one's own, and offers a friend who isn't tagged yet", async () => {
      const start = recent();
      const own = await log(anna, { start, with: timId, sets: [[40, 10]] });
      const c = group({ start });
      const t = await send(c);
      expect((await session(anna, own)).linked).toMatchObject({ name: "tim" });
      await befriend(anna, bo, "bo@example.com");
      await log(bo, { start, with: timId, more: [annaId], sets: [[50, 8]] });
      expect(await session(anna, own)).toMatchObject({ linked: { names: ["tim", "bo"] }, suggestion: { userId: boId } });

      await ctx.db.delete(schema.workouts);
      const mine = await log(anna, { start, sets: [[40, 10]] });
      const again = await send(group({ start }));
      expect(again).not.toBe(t);
      await answer(anna, again, "mine");
      expect((await alive()).find((w) => w.id === mine)).toMatchObject({ morePartners: [{ userId: timId }, { userId: boId, name: "bo" }] });
    });
  });

  describe("when the friend has a workout of their own from the same time", () => {
    /** Anna's own (4 sets, not tagged) 30 min before Tim's, an hour long. */
    async function clash(offset = -30, tag: string | null = null) {
      const start = recent();
      const own = await log(anna, { start: min(start, offset), with: tag, sets: [[40, 10], [40, 10], [40, 10], [40, 10]] });
      pushed.length = 0;
      return { own, t: await send(tims([{ kg: 30, reps: 10 }], { start })) };
    }

    it("asks which to keep", async () => {
      const { own, t } = await clash();
      expect(pushed).toMatchObject([{ userId: annaId, payload: { body: "You have one of your own from that time. Tap to choose which to keep.", url: "/friends/notifications" } }]);
      expect(await invites()).toMatchObject([{ id: t, mine: { exercises: 1, sets: 4 }, theirs: { exercises: 1, sets: 1 } }]);
      expect(await session(anna, own)).toMatchObject({ conflictWith: "tim" });
      expect((await alive()).map((w) => w.id)).toEqual([own]);
    });

    it("keep mine: it's tagged and linked", async () => {
      const { own, t } = await clash();
      await answer(anna, t, "mine");
      expect(await alive()).toMatchObject([{ id: own, morePartners: [{ userId: timId, name: "tim" }] }]);
      expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 1600 });
      expect(pushed).toHaveLength(1);
    });

    it("use theirs deletes her own; keep both doesn't", async () => {
      const a = await clash();
      await answer(anna, a.t, "both");
      expect((await alive()).map((w) => w.id)).toEqual([a.own]);
      await ctx.db.delete(schema.workouts);
      const b = await clash();
      await answer(anna, b.t, "theirs");
      expect(await alive()).toEqual([]);
      expect((await pullOf(anna)).changes.workoutSets.every((s) => s.deletedAt)).toBe(true);
    });

    it("asks nothing when both tagged each other, and only whether to add it when the other workout was earlier", async () => {
      const { t } = await clash(-30, timId);
      expect(await invites()).toEqual([]);
      expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 1600 });
      expect(pushed).toMatchObject([{ payload: { title: "You and tim lifted 2.1 t together" } }]);
      await ctx.db.delete(schema.workouts);
      await clash(-90);
      expect(await invites()).toMatchObject([{ mine: null }]);
    });

    it("closes the question when her own, tagged, arrives afterwards", async () => {
      const start = recent();
      const t = await send(tims([{ kg: 30, reps: 10 }], { start }));
      expect(await invites()).toHaveLength(1);
      await log(anna, { start: min(start, 5), with: timId, sets: [[40, 10]] });
      expect(await invites()).toEqual([]);
      expect((await session(tim, t)).linked).toMatchObject({ volumeKg: 400 });
    });
  });
});
