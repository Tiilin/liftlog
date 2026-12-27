import { schema } from "@liftlog/db";
import { dayWodResponseSchema, friendsResponseSchema, type LoggedWod } from "@liftlog/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers";

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;
let bo: string;
let annaId: string;

const req = (cookie: string, method = "GET", body?: unknown) => ({ method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const friendIds = async (cookie: string) => new Map(friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", req(cookie))).json()).friends.map((f) => [f.name, f.userId]));

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com, bo@example.com");
  [tim, anna, bo] = [(await ctx.signIn("tim@example.com"))!, (await ctx.signIn("anna@example.com"))!, (await ctx.signIn("bo@example.com"))!];
  // Tim and Anna are friends; Bo is nobody's.
  await ctx.app.request("/api/friends/requests", req(tim, "POST", { email: "anna@example.com" }));
  await ctx.app.request("/api/friends/requests", req(anna, "POST", { email: "tim@example.com" }));
  annaId = (await friendIds(tim)).get("anna")!;
}, 30_000);

const grace = (seconds: number | null, day: string | null): LoggedWod => ({
  id: "grace", name: "Grace", format: "time", minutes: null, rounds: 1, scheme: null, alternate: false, level: "beginner",
  moves: [{ slug: "Clean_and_Jerk", name: "Clean and jerks", amount: 30, unit: "reps", kg: 30 }],
  day, result: seconds === null ? null : { seconds, rounds: 0, reps: 0, parts: null, splits: [] },
});

let n = 0;
async function log(cookie: string, date: string, wod: LoggedWod | null, more: { hour?: number; finished?: boolean; deleted?: boolean } = {}) {
  const at = (h: number) => `${date}T${String(h).padStart(2, "0")}:00:00.000Z`;
  const hour = more.hour ?? 10;
  const row = {
    id: `bbbbbbbb-0000-4000-8000-${String(++n).padStart(12, "0")}`, userId: "x", routineId: null, variant: null, notes: "Felt awful", wod,
    startedAt: at(hour), finishedAt: more.finished === false ? null : at(hour + 1), createdAt: at(hour), updatedAt: at(hour + 1), deletedAt: more.deleted ? at(hour + 1) : null,
  };
  const res = await ctx.app.request("/api/sync/push", req(cookie, "POST", { changes: { workouts: [row] } }));
  expect(await res.json()).toMatchObject({ applied: 1 });
}
const board = async (cookie: string, day: string) => dayWodResponseSchema.parse(await (await ctx.app.request(`/api/wods/days/${day}`, req(cookie))).json()).friends;

describe("friends on the day's WOD", () => {
  it("shows a friend's latest result with their streak, and nothing else from the workout", async () => {
    await log(anna, "2026-12-25", grace(300, "2026-12-25"));
    await log(anna, "2026-12-26", grace(290, "2026-12-26"));
    await log(anna, "2026-12-27", grace(280, "2026-12-27"));
    await log(anna, "2026-12-27", grace(270, "2026-12-27"), { hour: 15 });
    await log(bo, "2026-12-27", grace(100, "2026-12-27"));

    const seen = await board(tim, "2026-12-27");
    expect(seen).toMatchObject([{ userId: annaId, name: "anna", streak: 3, wod: { name: "Grace", level: "beginner", result: { seconds: 270 } } }]);
    expect(JSON.stringify(seen)).not.toContain("Felt awful");
    expect((await board(tim, "2026-12-26"))[0]?.streak).toBe(2);
    expect(await board(bo, "2026-12-27")).toEqual([]);
    // Your own is on your phone already.
    expect(await board(anna, "2026-12-27")).toEqual([]);
  });

  it("leaves out WODs done as something else than the day's, unfinished and deleted ones", async () => {
    await log(anna, "2027-01-10", grace(200, null));
    await log(anna, "2027-01-10", grace(null, "2027-01-10"), { finished: false });
    await log(anna, "2027-01-10", grace(200, "2027-01-10"), { deleted: true });
    await log(anna, "2027-01-10", null);
    expect(await board(tim, "2027-01-10")).toEqual([]);
  });

  it("respects the sharing switch, and answers only for a real day to someone signed in", async () => {
    const share = (shareProfile: boolean) => ctx.app.request("/api/profile/settings", req(anna, "PUT", { weeklyGoal: 3, shareProfile, shareRecords: true }));
    await share(false);
    expect(await board(tim, "2026-12-27")).toEqual([]);
    await share(true);
    expect(await board(tim, "2026-12-27")).toHaveLength(1);
    expect((await ctx.app.request("/api/wods/days/yesterday", req(tim))).status).toBe(400);
    expect((await ctx.app.request("/api/wods/days/2026-12-27")).status).toBe(401);
  });

  it("goes with the account when it is deleted", async () => {
    const stamp = new Date();
    await ctx.db.insert(schema.wods).values({ id: "cccccccc-0000-4000-8000-000000000001", userId: annaId, wod: grace(null, null), createdAt: stamp, updatedAt: stamp });
    await ctx.db.delete(schema.user);
    expect(await ctx.db.select().from(schema.wods)).toEqual([]);
  });
});
