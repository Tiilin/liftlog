import { friendsResponseSchema, meResponseSchema, notificationSettingsSchema, type ProfileSummary, type PushPayload } from "@liftlog/shared";
import { schema } from "@liftlog/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createPush, type PushSender, type StoredSubscription } from "../src/push";
import { setup } from "./helpers";

const SECRET = "test-job-secret-test-job-secret-123456";
const sent: { endpoint: string; payload: PushPayload }[] = [];
const goneEndpoints = new Set<string>();
const sender: PushSender = {
  async send(sub: StoredSubscription, payload) {
    if (goneEndpoints.has(sub.endpoint)) return "gone";
    sent.push({ endpoint: sub.endpoint, payload });
    return "ok";
  },
};
let now = new Date("2026-12-16T17:05:00Z"); // Wednesday 18:05 in Stockholm

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com", "", (db) => ({
    push: createPush(db, sender, "BPublicKey"),
    jobSecret: SECRET,
    now: () => now,
  }));
  tim = (await ctx.signIn("tim@example.com"))!;
  anna = (await ctx.signIn("anna@example.com"))!;
}, 30_000);

const req = (cookie: string, method: string, body?: unknown) => ({
  method,
  headers: { cookie, "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const subscribe = (cookie: string, endpoint: string) =>
  ctx.app.request("/api/notifications/subscriptions", req(cookie, "POST", { endpoint, keys: { p256dh: "BKey", auth: "secret" }, timeZone: "Europe/Stockholm" }));
const runJob = (secret = SECRET) => ctx.app.request("/api/jobs/notify", { method: "POST", headers: { authorization: `Bearer ${secret}` } });
const settle = () => new Promise((r) => setTimeout(r, 20)); // friend pushes are sent in the background

const SUMMARY: ProfileSummary = {
  weekStart: "2026-12-14",
  weeklyGoal: 3,
  thisWeek: 1,
  streak: 6,
  workoutsThisMonth: 5,
  totalWorkouts: 50,
  lastWorkout: null,
  achievements: { unlocked: 3, total: 30, recent: [] },
  week: { volumeKg: 4200, minutes: 60, prs: 1 },
};

describe("notifications", () => {
  it("are all off until the user enables them", async () => {
    const res = await ctx.app.request("/api/notifications/settings", { headers: { cookie: tim } });
    expect(notificationSettingsSchema.parse(await res.json())).toEqual({ friends: false, nudges: false, summary: false, timeZone: null });
    expect(await (await ctx.app.request("/api/notifications/config", { headers: { cookie: tim } })).json()).toEqual({ publicKey: "BPublicKey" });
  });

  it("registers a device and saves preferences per type", async () => {
    expect((await subscribe(tim, "https://web.push.apple.com/tim-phone")).status).toBe(201);
    expect((await subscribe(tim, "http://insecure.example/x")).status).toBe(400);
    const res = await ctx.app.request("/api/notifications/settings", req(tim, "PUT", { friends: true, nudges: true, summary: true }));
    expect(await res.json()).toEqual({ friends: true, nudges: true, summary: true, timeZone: "Europe/Stockholm" });
    expect((await ctx.app.request("/api/notifications/settings", req(tim, "PUT", { timeZone: "Mars/Olympus" }))).status).toBe(400);
  });

  it("friend requests and accepts push to the other person, if they want friend pushes", async () => {
    await ctx.app.request("/api/friends/requests", req(anna, "POST", { email: "tim@example.com" }));
    await settle();
    expect(sent.map((s) => s.payload)).toEqual([{ title: "anna wants to be friends on Crosscut", body: "Tap to see the request", url: "/friends/notifications", tag: "friend-request" }]);

    // Anna hasn't enabled notifications, so Tim accepting sends nothing to her.
    sent.length = 0;
    const [incoming] = friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie: tim } })).json()).incoming;
    await ctx.app.request(`/api/friends/requests/${incoming!.id}/accept`, req(tim, "POST"));
    await settle();
    expect(sent).toEqual([]);

    await subscribe(anna, "https://fcm.googleapis.com/anna");
    await ctx.app.request("/api/notifications/settings", req(anna, "PUT", { friends: true }));
    const timId = meResponseSchema.parse(await (await ctx.app.request("/api/me", { headers: { cookie: tim } })).json()).id;
    await ctx.app.request(`/api/friends/${timId}`, req(anna, "DELETE"));
    await ctx.app.request("/api/friends/requests", req(anna, "POST", { email: "tim@example.com" }));
    const [again] = friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie: tim } })).json()).incoming;
    await ctx.app.request(`/api/friends/requests/${again!.id}/accept`, req(tim, "POST"));
    await settle();
    expect(sent.find((s) => s.endpoint.endsWith("/anna"))?.payload.title).toBe("tim accepted your friend request");
  });

  it("friends never see the week totals meant for the owner's own summary", async () => {
    await ctx.app.request("/api/profile/summary", req(tim, "PUT", SUMMARY));
    const list = (await (await ctx.app.request("/api/friends", { headers: { cookie: anna } })).json()) as { friends: { summary: ProfileSummary }[] };
    expect(list.friends[0]!.summary.streak).toBe(6);
    expect(list.friends[0]!.summary.week).toBeUndefined();
  });

  it("the job needs the shared secret", async () => {
    expect((await runJob("wrong")).status).toBe(401);
    expect((await ctx.app.request("/api/jobs/notify", { method: "POST" })).status).toBe(401);
  });

  it("nudges on Wednesday evening when the streak is at risk, once a day", async () => {
    sent.length = 0;
    expect(await (await runJob()).json()).toMatchObject({ nudges: 1, summaries: 0 });
    expect(sent.map((s) => s.payload.body)).toEqual(["2 more workouts this week keeps your 6-week streak going"]);
    now = new Date("2026-12-16T18:05:00Z"); // 19:05, next hourly run
    expect(await (await runJob()).json()).toMatchObject({ nudges: 0 });
    expect(sent).toHaveLength(1);
  });

  it("no nudge once the week's goal is met", async () => {
    sent.length = 0;
    await ctx.app.request("/api/profile/summary", req(tim, "PUT", { ...SUMMARY, thisWeek: 3, streak: 7 }));
    now = new Date("2026-12-19T17:05:00Z"); // Saturday 18:05
    expect(await (await runJob()).json()).toMatchObject({ nudges: 0 });
    expect(sent).toEqual([]);
  });

  it("sends the Friday summary once, and only to those who want it", async () => {
    sent.length = 0;
    now = new Date("2026-12-18T16:10:00Z"); // Friday 17:10
    expect(await (await runJob()).json()).toMatchObject({ summaries: 1 });
    expect(sent[0]!.payload).toMatchObject({ title: "Your week: 3 workouts", url: "/week" });
    expect(await (await runJob()).json()).toMatchObject({ summaries: 0 });

    await ctx.app.request("/api/notifications/settings", req(tim, "PUT", { summary: false }));
    await ctx.db.update(schema.profiles).set({ lastSummaryWeek: null });
    expect(await (await runJob()).json()).toMatchObject({ summaries: 0 });
  });

  it("removes subscriptions the push service says are gone", async () => {
    goneEndpoints.add("https://web.push.apple.com/tim-phone");
    await ctx.app.request("/api/notifications/settings", req(tim, "PUT", { summary: true }));
    await runJob();
    const [row] = await ctx.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, "https://web.push.apple.com/tim-phone"));
    expect(row!.deletedAt).not.toBeNull();
    // Subscribing again (e.g. after re-enabling) brings it back.
    goneEndpoints.clear();
    await subscribe(tim, "https://web.push.apple.com/tim-phone");
    const [back] = await ctx.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, "https://web.push.apple.com/tim-phone"));
    expect(back!.deletedAt).toBeNull();
  });

  it("a device can unsubscribe", async () => {
    await ctx.app.request("/api/notifications/subscriptions", req(tim, "DELETE", { endpoint: "https://web.push.apple.com/tim-phone" }));
    const [row] = await ctx.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, "https://web.push.apple.com/tim-phone"));
    expect(row!.deletedAt).not.toBeNull();
  });
});
