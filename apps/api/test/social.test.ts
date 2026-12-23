import { friendsBadgeResponseSchema, friendsResponseSchema, profileSettingsSchema, summaryAsOf, type ProfileSummary } from "@liftlog/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers";

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;
let bo: string;

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com, bo@example.com");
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
    expect(await badge(anna)).toEqual({ incoming: 1, highFives: 0, partnerConflicts: 0, routineInvites: 0, partnerRequests: 0, partners: [] });
    const incoming = (await friends(anna)).incoming;
    expect(incoming).toMatchObject([{ name: "tim", email: "tim@example.com" }]);
    // Tim can't accept his own request.
    expect((await ctx.app.request(`/api/friends/requests/${incoming[0]!.id}/accept`, req(tim, "POST"))).status).toBe(404);
    expect((await ctx.app.request(`/api/friends/requests/${incoming[0]!.id}/accept`, req(anna, "POST"))).status).toBe(200);

    expect((await ctx.app.request("/api/profile/summary", req(anna, "PUT", SUMMARY))).status).toBe(204);
    const seen = (await friends(tim)).friends;
    expect(seen).toMatchObject([{ name: "anna", summary: { streak: 5, records: [{ weightKg: 140 }] } }]);
    expect((await friends(bo)).friends).toEqual([]);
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
    expect(await badge(anna)).toEqual({ incoming: 0, highFives: 1, partnerConflicts: 0, routineInvites: 0, partnerRequests: 0, partners: [] });
    expect((await friends(anna)).highFives).toMatchObject([{ fromName: "tim", kind: "streak" }]);
    await ctx.app.request("/api/friends/high-fives/seen", req(anna, "POST"));
    expect(await badge(anna)).toEqual({ incoming: 0, highFives: 0, partnerConflicts: 0, routineInvites: 0, partnerRequests: 0, partners: [] });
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
