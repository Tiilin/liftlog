import { friendsBadgeResponseSchema, friendsResponseSchema, profileSettingsSchema, summaryAsOf, type ProfileSummary, type PushPayload } from "@liftlog/shared";
import { beforeAll, describe, expect, it } from "vitest";
import type { Push } from "../src/push";
import { setup } from "./helpers";

const pushed: { userId: string; type: string; payload: PushPayload }[] = [];
const fakePush: Push = { publicKey: null, notify: async (userId, type, payload) => (pushed.push({ userId, type, payload }), 1), sendToUser: async () => 0 };

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;
let bo: string;

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com, bo@example.com", "", () => ({ push: fakePush }));
  tim = (await ctx.signIn("tim@example.com"))!;
  anna = (await ctx.signIn("anna@example.com"))!;
  bo = (await ctx.signIn("bo@example.com"))!;
}, 30_000);

const req = (cookie: string, method: string, body?: unknown) => ({
  method,
  headers: { cookie, "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const friends = async (cookie: string) => friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie } })).json());
const badge = async (cookie: string) => friendsBadgeResponseSchema.parse(await (await ctx.app.request("/api/friends/badge", { headers: { cookie } })).json());

const SUMMARY: ProfileSummary = {
  weekStart: "2026-12-14",
  weeklyGoal: 3,
  thisWeek: 3,
  streak: 5,
  workoutsThisMonth: 9,
  totalWorkouts: 120,
  lastWorkout: { id: "00000000-0000-4000-8000-0000000000aa", day: "2026-12-17", label: "Legs" },
  achievements: { unlocked: 12, total: 30, recent: [{ id: "workouts-100", icon: "🥈", title: "Centurion", day: "2026-12-17" }] },
  records: [{ exerciseId: "00000000-0000-4000-8000-0000000000bb", name: "Barbell Squat", weightKg: 140, reps: 3, day: "2026-12-10" }],
};

describe("friends", () => {
  it("settings default sensibly and can be changed", async () => {
    expect(profileSettingsSchema.parse(await (await ctx.app.request("/api/profile/settings", { headers: { cookie: anna } })).json())).toEqual({ weeklyGoal: 3, shareProfile: true, shareRecords: true });
    expect((await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: true, shareRecords: true }))).status).toBe(200);
    expect((await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 9, shareProfile: true, shareRecords: true }))).status).toBe(400);
  });

  it("requests don't reveal whether an email has an account", async () => {
    const unknown = await ctx.app.request("/api/friends/requests", req(tim, "POST", { email: "nobody@example.com" }));
    const known = await ctx.app.request("/api/friends/requests", req(tim, "POST", { email: "Anna@Example.com" }));
    expect([unknown.status, known.status]).toEqual([202, 202]);
    expect(await unknown.json()).toEqual(await known.json());
    expect((await ctx.app.request("/api/friends/requests", req(tim, "POST", { email: "tim@example.com" }))).status).toBe(400);
  });

  it("the other person accepts; only friends see the shared summary", async () => {
    expect((await friends(tim)).outgoing.map((r) => r.email)).toEqual(["anna@example.com"]);
    expect(await badge(anna)).toEqual({ incoming: 1, highFives: 0, cheers: 0, cheerReplies: 0, newFriends: 0, workoutInvites: 0, routineInvites: 0, partners: expect.any(Array) });
    const incoming = (await friends(anna)).incoming;
    expect(incoming).toMatchObject([{ name: "tim", email: "tim@example.com" }]);
    // Tim can't accept his own request.
    expect((await ctx.app.request(`/api/friends/requests/${incoming[0]!.id}/accept`, req(tim, "POST"))).status).toBe(404);
    expect((await ctx.app.request(`/api/friends/requests/${incoming[0]!.id}/accept`, req(anna, "POST"))).status).toBe(200);

    expect((await ctx.app.request("/api/profile/summary", req(anna, "PUT", SUMMARY))).status).toBe(204);
    const seen = (await friends(tim)).friends;
    expect(seen).toMatchObject([{ name: "anna", summary: { streak: 5, records: [{ weightKg: 140 }] } }]);
    expect((await friends(bo)).friends).toEqual([]);

    // Tim asked, so the yes is news to Tim, once.
    expect((await badge(tim)).newFriends).toBe(1);
    expect((await friends(tim)).newFriends).toMatchObject([{ userId: seen[0]!.userId, name: "anna" }]);
    expect((await friends(anna)).newFriends).toEqual([]);
    expect(pushed.at(-1)!.payload).toMatchObject({ title: "anna accepted your friend request", url: `/friends/${seen[0]!.userId}` });
    await ctx.app.request("/api/friends/high-fives/seen", req(tim, "POST"));
    expect((await badge(tim)).newFriends).toBe(0);
    expect((await friends(tim)).newFriends).toEqual([]);
  });

  it("asking someone who already asked you makes you friends", async () => {
    await ctx.app.request("/api/friends/requests", req(bo, "POST", { email: "tim@example.com" }));
    await ctx.app.request("/api/friends/requests", req(tim, "POST", { email: "bo@example.com" }));
    expect((await friends(tim)).friends.map((f) => f.name).sort()).toEqual(["anna", "bo"]);
    expect((await friends(bo)).incoming).toEqual([]);
  });

  it("sharing switches hide records or the whole summary", async () => {
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: true, shareRecords: false }));
    const a = (await friends(tim)).friends.find((f) => f.name === "anna")!;
    expect(a.summary?.records).toBeUndefined();
    expect(a.summary?.streak).toBe(5);
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: false, shareRecords: false }));
    expect((await friends(tim)).friends.find((f) => f.name === "anna")!.summary).toBeNull();
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: true, shareRecords: true }));
  });

  it("high-fives: friends only, once per thing, then marked seen", async () => {
    const annaId = (await friends(tim)).friends.find((f) => f.name === "anna")!.userId;
    const timId = (await friends(anna)).friends[0]!.userId;
    const five = { kind: "streak", ref: "2026-12-14" };
    expect((await ctx.app.request(`/api/friends/${annaId}/high-fives`, req(tim, "POST", five))).status).toBe(201);
    expect((await ctx.app.request(`/api/friends/${annaId}/high-fives`, req(tim, "POST", five))).status).toBe(201); // idempotent
    expect((await ctx.app.request(`/api/friends/${timId}/high-fives`, req(bo, "POST", five))).status).toBe(201);
    expect((await ctx.app.request(`/api/friends/${annaId}/high-fives`, req(bo, "POST", five))).status).toBe(403); // bo and anna aren't friends

    expect((await friends(tim)).friends.find((f) => f.name === "anna")!.givenHighFives).toEqual([five]);
    expect(await badge(anna)).toEqual({ incoming: 0, highFives: 1, cheers: 0, cheerReplies: 0, newFriends: 0, workoutInvites: 0, routineInvites: 0, partners: expect.any(Array) });
    expect((await friends(anna)).highFives).toMatchObject([{ fromName: "tim", kind: "streak", ref: "2026-12-14" }]);
    await ctx.app.request("/api/friends/high-fives/seen", req(anna, "POST"));
    expect(await badge(anna)).toEqual({ incoming: 0, highFives: 0, cheers: 0, cheerReplies: 0, newFriends: 0, workoutInvites: 0, routineInvites: 0, partners: expect.any(Array) });
  });

  it("cheers: friends only, one a day with one push, then marked seen", async () => {
    const annaId = (await friends(tim)).friends.find((f) => f.name === "anna")!.userId;
    const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const cheer = async (cookie: string, body: unknown) => (await ctx.app.request(`/api/friends/${annaId}/cheers`, req(cookie, "POST", body))).status;
    pushed.length = 0;
    expect(await cheer(bo, { cheer: "got-this", day: day() })).toBe(403); // bo and anna aren't friends
    expect(await cheer(tim, { cheer: "You're behind", day: day() })).toBe(400); // only the ready-made ones
    expect(await cheer(tim, { cheer: "got-this", day: day(3) })).toBe(400); // not ahead of time
    expect(await cheer(tim, { cheer: "rooting", day: day(-1) })).toBe(201);
    expect(await cheer(tim, { cheer: "got-this", day: day() })).toBe(201);
    expect(await cheer(tim, { cheer: "together", day: day() })).toBe(201); // the second one the same day changes nothing

    expect(pushed.map((p) => [p.userId, p.type, p.payload.title, p.payload.body])).toEqual([
      [annaId, "friends", "tim is cheering for you", "I'm rooting for you"],
      [annaId, "friends", "tim is cheering for you", "You've got this!"],
    ]);
    expect((await friends(tim)).friends.find((f) => f.name === "anna")!.lastCheer).toEqual({ cheer: "got-this", day: day() });
    expect((await friends(anna)).friends[0]!.lastCheer).toBeNull();
    expect((await badge(anna)).cheers).toBe(2);
    expect((await friends(anna)).cheers).toMatchObject([{ fromName: "tim", cheer: "got-this" }, { fromName: "tim", cheer: "rooting" }]);
    await ctx.app.request("/api/friends/high-fives/seen", req(anna, "POST"));
    expect((await badge(anna)).cheers).toBe(0);
    expect((await friends(anna)).cheers).toEqual([]);
  });

  it("a cheer can be answered once, by the one who got it, with an answer that fits", async () => {
    const annaId = (await friends(tim)).friends.find((f) => f.name === "anna")!.userId;
    const timId = (await friends(anna)).friends[0]!.userId;
    const send = async (from: string, to: string, cheer: string, offset: number) =>
      (await ctx.app.request(`/api/friends/${to}/cheers`, req(from, "POST", { cheer, day: new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10) }))).status;
    const reply = async (cookie: string, id: string, answer: string) => (await ctx.app.request(`/api/friends/cheers/${id}/reply`, req(cookie, "POST", { reply: answer }))).status;

    expect(await send(anna, timId, "together", 0)).toBe(201);
    expect(await send(anna, timId, "keep-it-up", 1)).toBe(201);
    await ctx.app.request("/api/friends/high-fives/seen", req(tim, "POST"));
    // The question stays until it's answered, but is no longer new.
    expect((await badge(tim)).cheers).toBe(0);
    const [question, ...rest] = (await friends(tim)).cheers!;
    expect(rest).toEqual([]);
    expect(question).toMatchObject({ fromName: "anna", cheer: "together", seen: true });

    pushed.length = 0;
    expect(await reply(anna, question!.id, "yes")).toBe(404); // her own cheer
    expect(await reply(bo, question!.id, "yes")).toBe(404);
    expect(await reply(tim, "nope", "yes")).toBe(400);
    expect(await reply(tim, question!.id, "never")).toBe(400);
    expect(await reply(tim, question!.id, "thanks")).toBe(400); // that's no answer to a question
    expect(await reply(tim, question!.id, "yes")).toBe(200);
    expect(await reply(tim, question!.id, "later")).toBe(200); // the first answer counts
    expect(pushed.map((p) => [p.userId, p.payload.title, p.payload.body])).toEqual([[annaId, "tim: I'm in!", "You said: Want to train together?"]]);
    expect((await friends(tim)).cheers).toEqual([]);
    expect((await badge(anna)).cheerReplies).toBe(1);
    expect((await friends(anna)).cheerReplies).toMatchObject([{ id: question!.id, fromName: "tim", cheer: "together", reply: "yes" }]);
    await ctx.app.request("/api/friends/high-fives/seen", req(anna, "POST"));
    expect((await badge(anna)).cheerReplies).toBe(0);
    expect((await friends(anna)).cheerReplies).toEqual([]);

    // A thank you is there to see, but doesn't buzz.
    pushed.length = 0;
    expect(await send(tim, annaId, "rooting", 1)).toBe(201);
    const [cheer] = (await friends(anna)).cheers!;
    expect(await reply(anna, cheer!.id, "thanks")).toBe(200);
    expect(pushed.map((p) => p.payload.title)).toEqual(["tim is cheering for you"]);
    expect((await friends(tim)).cheerReplies).toMatchObject([{ fromName: "anna", reply: "thanks" }]);
  });

  it("the feed has friends' last two weeks, without what they don't share", async () => {
    const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
    const squat = { exerciseId: "00000000-0000-4000-8000-0000000000bb", name: "Barbell Squat" };
    const workout = (n: number, daysAgo: number) => ({ id: `00000000-0000-4000-8000-0000000000a${n}`, day: day(daysAgo), label: "Legs", minutes: 61, exercises: [squat] });
    const summary: ProfileSummary = {
      ...SUMMARY,
      recentWorkouts: [workout(1, 1), workout(2, 5), workout(3, 20)],
      achievements: { unlocked: 2, total: 30, recent: [{ id: "workouts-100", title: "Centurion", day: day(1) }, { id: "workouts-50", title: "Fifty", day: day(40) }] },
      records: [{ ...squat, weightKg: 140, reps: 3, day: day(3), improved: true }, { ...squat, exerciseId: workout(9, 0).id, weightKg: 60, reps: 5, day: day(3) }],
    };
    expect((await ctx.app.request("/api/profile/summary", req(anna, "PUT", summary))).status).toBe(204);
    const res = await friends(tim);
    expect(res.feed!.map((i) => [i.kind, i.day])).toEqual([["workout", day(1)], ["achievement", day(1)], ["record", day(3)], ["workout", day(5)]]);
    expect(res.feed![0]).toEqual({ kind: "workout", userId: res.friends.find((f) => f.name === "anna")!.userId, ...workout(1, 1) });
    // Sent once, in the feed.
    expect(res.friends.find((f) => f.name === "anna")!.summary!.recentWorkouts).toBeUndefined();

    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: true, shareRecords: false }));
    expect((await friends(tim)).feed!.map((i) => i.kind)).toEqual(["workout", "achievement", "workout"]);
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: false, shareRecords: true }));
    expect((await friends(tim)).feed).toEqual([]);
    await ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 4, shareProfile: true, shareRecords: true }));
    // Strangers see nothing.
    expect((await friends(bo)).feed).toEqual([]);
  });

  it("shows who gave a workout a high-five, to its owner and to other friends", async () => {
    const id = "00000000-0000-4000-8000-0000000000c1";
    const recentWorkouts = [{ id, day: new Date().toISOString().slice(0, 10), time: "18:20", place: { name: "Nordic Gym", kind: "gym" }, label: "Legs", minutes: 61, exercises: [] }];
    expect((await ctx.app.request("/api/profile/summary", req(tim, "PUT", { ...SUMMARY, recentWorkouts }))).status).toBe(204);
    const timId = (await friends(anna)).friends[0]!.userId;
    const five = { kind: "workout", ref: id };
    await ctx.app.request(`/api/friends/${timId}/high-fives`, req(anna, "POST", five));
    await ctx.app.request(`/api/friends/${timId}/high-fives`, req(bo, "POST", five));

    expect((await friends(tim)).workoutHighFives![id]!.map((p) => p.name)).toEqual(["bo", "anna"]);
    // Anna sees Bo's, by name only since they aren't friends. Her own is in givenHighFives.
    const seen = await friends(anna);
    expect(seen.feed!.find((i) => i.id === id)).toMatchObject({ time: "18:20", place: { name: "Nordic Gym", kind: "gym" }, highFives: [{ name: "bo", avatarHash: null }] });
    expect(seen.friends[0]!.givenHighFives).toContainEqual(five);
    // Bo stops sharing: only Tim, who got it, still sees who it was from.
    await ctx.app.request("/api/profile/settings", req(bo, "PUT", { weeklyGoal: 3, shareProfile: false, shareRecords: true }));
    expect((await friends(anna)).feed!.find((i) => i.id === id)).not.toHaveProperty("highFives");
    expect((await friends(tim)).workoutHighFives![id]).toHaveLength(2);
  });

  it("removing a friend stops sharing both ways", async () => {
    const boId = (await friends(tim)).friends.find((f) => f.name === "bo")!.userId;
    await ctx.app.request(`/api/friends/${boId}`, req(tim, "DELETE"));
    expect((await friends(bo)).friends).toEqual([]);
    expect((await friends(tim)).friends.map((f) => f.name)).toEqual(["anna"]);
  });

  it("an old summary doesn't keep bragging", () => {
    expect(summaryAsOf(SUMMARY, "2026-12-14")).toEqual({ thisWeek: 3, streak: 5 });
    expect(summaryAsOf(SUMMARY, "2026-12-21")).toEqual({ thisWeek: 0, streak: 5 });
    expect(summaryAsOf({ ...SUMMARY, thisWeek: 1 }, "2026-12-21")).toEqual({ thisWeek: 0, streak: 0 });
    expect(summaryAsOf(SUMMARY, "2026-12-28")).toEqual({ thisWeek: 0, streak: 0 });
  });
});
