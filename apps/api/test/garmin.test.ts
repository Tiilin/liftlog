import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { schema } from "@liftlog/db";
import { garminResponseSchema, garminTypeSlug } from "@liftlog/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxiedFetch } from "../src/garmin";
import { ORIGIN, setup } from "./helpers";

const KEY = "garmin-key-123";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
const START = `${day(-2).slice(0, 10)} 08:12:00`;
const raw = (activityId: number, typeKey: string, extra: object = {}) => ({
  activityId, activityType: { typeId: 1, typeKey }, startTimeGMT: START, distance: 8240.7, duration: 2710.4, elevationGain: 83.6, averageHR: 151.2, ...extra,
});

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;
/** What Garmin has and accepts. */
let watch: { key: string | null; activities: unknown[]; down: boolean; tokens: Set<string> };
const garmin = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const calls = (part: string) => garmin.mock.calls.filter(([url]) => url.includes(part));

const send = (cookie: string, method: string, path = "", body?: unknown) =>
  ctx.app.request(`/api/garmin${path}`, { method, headers: { cookie, "content-type": "application/json", origin: ORIGIN }, body: body === undefined ? undefined : JSON.stringify(body) });
const get = async () => garminResponseSchema.parse(await (await send(tim, "GET")).json());
const connect = (key = KEY) => send(tim, "PUT", "", { key });

beforeEach(async () => {
  watch = { key: KEY, activities: [raw(1, "running")], down: false, tokens: new Set() };
  let n = 0;
  garmin.mockReset().mockImplementation(async (url, init) => {
    if (watch.down) return new Response("oops", { status: 503 });
    const auth = new Headers(init.headers).get("authorization");
    if (url.endsWith("/token")) {
      if (auth !== `ApiKey ${watch.key}`) return new Response("", { status: 401 });
      const token = `h.${Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 86_400, n: n++ })).toString("base64url")}.s`;
      watch.tokens.add(token);
      return new Response(`${token}\n`);
    }
    if (!watch.tokens.has(auth!.replace("Bearer ", ""))) return new Response("", { status: 401 });
    return Response.json(watch.activities);
  });
  ctx = await setup("anna@example.com", "tim@example.com", () => ({ garminFetch: garmin as unknown as typeof fetch }));
  tim = (await ctx.signIn("tim@example.com"))!;
  anna = (await ctx.signIn("anna@example.com"))!;
}, 30_000);

describe("garmin", () => {
  it("is for everyone signed in, each with a key and activities of their own", async () => {
    await connect();
    expect((await send("", "GET")).status).toBe(401);
    expect((await send("", "PUT", "", { key: KEY })).status).toBe(401);
    expect(await (await send(anna, "GET")).json()).toMatchObject({ status: "off", activities: [] });
    expect(await (await send(anna, "PUT", "", { key: KEY })).json()).toMatchObject({ status: "on" });
    await send(anna, "POST", "/answer", { skipped: ["1"] });
    expect(await (await send(anna, "GET")).json()).toMatchObject({ started: true, activities: [] });
    expect(await get()).toMatchObject({ started: false, activities: [{ id: "1" }] });
    await send(anna, "DELETE");
    expect((await get()).status).toBe("on");
  });

  it("shares the day's requests, so one user can't use up everyone's", async () => {
    await connect();
    await send(anna, "PUT", "", { key: KEY });
    const statuses: number[] = [];
    for (let i = 0; i < 9; i++) statuses.push((await send(tim, "GET")).status);
    expect(statuses).toEqual([...Array<number>(7).fill(200), 502, 502]);
    expect((await send(anna, "GET")).status).toBe(200);
    // A new day, a new share.
    await ctx.db.update(schema.garminConnections).set({ usageDay: "2020-01-01" });
    expect((await send(tim, "GET")).status).toBe(200);
  });

  it("stops someone who keeps trying keys", async () => {
    for (let i = 0; i < 5; i++) expect((await connect("wrong")).status).toBe(400);
    expect((await connect()).status).toBe(429);
    expect(garmin).toHaveBeenCalledTimes(5);
    expect((await send(anna, "PUT", "", { key: KEY })).status).toBe(200);
  });

  it("connects with a key, which is stored encrypted and never sent back", async () => {
    expect(await get()).toMatchObject({ status: "off" });
    const res = await connect(` ${KEY}\n`);
    const text = await res.text();
    expect([res.status, text.includes(KEY)]).toEqual([200, false]);
    expect(garminResponseSchema.parse(JSON.parse(text))).toEqual({
      status: "on", auto: true, started: false,
      activities: [{ id: "1", slug: "Running_Outdoor", startedAt: `${START.replace(" ", "T")}.000Z`, durationSeconds: 2710, distanceM: 8241, avgHeartRate: 151, climbM: 84 }],
    });
    const [row] = await ctx.db.select().from(schema.garminConnections);
    expect(row!.key).not.toContain(KEY);
    // The key goes to the token endpoint alone, and no redirect is followed.
    for (const [url, init] of garmin.mock.calls) {
      expect(JSON.stringify(init).includes(KEY)).toBe(url.endsWith("/token"));
      expect([url.startsWith("https://personal.connectapi.garmin.com/"), init.redirect]).toEqual([true, "error"]);
    }
  });

  it("saves nothing when the key is refused or Garmin is down", async () => {
    for (const key of ["wrong", "", "two words"]) expect((await connect(key)).status).toBe(400);
    watch.down = true;
    expect((await connect()).status).toBe(502);
    expect(await ctx.db.select().from(schema.garminConnections)).toEqual([]);
  });

  it("reuses the token, and gets a new one when it stops working", async () => {
    await connect();
    await get();
    expect(calls("/token")).toHaveLength(1);
    watch.tokens.clear();
    expect((await get()).activities).toHaveLength(1);
    expect(calls("/token")).toHaveLength(2);
  });

  it("keeps the token over a restart, encrypted, and forgets it with the key", async () => {
    await connect();
    const [row] = await ctx.db.select().from(schema.garminConnections);
    expect(row!.token).toBeTruthy();
    for (const token of watch.tokens) expect(row!.token).not.toContain(token);
    const restarted = await import("../src/app").then(({ createApp }) => createApp(ctx.db, ctx.auth, { access: ctx.access, garminFetch: garmin as unknown as typeof fetch }));
    expect((await restarted.request("/api/garmin", { headers: { cookie: tim } })).status).toBe(200);
    expect(calls("/token")).toHaveLength(1);
  });

  it("connects with a token alone, and gets the activities at the next check", async () => {
    const real = garmin.getMockImplementation()!;
    garmin.mockImplementation(async (url, init) => (url.endsWith("/token") ? real(url, init) : new Response("", { status: 503 })));
    expect(await (await connect()).json()).toMatchObject({ status: "on", activities: [] });
    garmin.mockImplementation(real);
    expect((await get()).activities).toHaveLength(1);
    expect(calls("/token")).toHaveLength(1);
  });

  it("stops at the day's requests, also after a restart, and goes on the next day", async () => {
    await connect();
    for (let i = 0; i < 13; i++) expect((await send(tim, "GET")).status).toBe(200);
    expect(garmin).toHaveBeenCalledTimes(15);
    const restarted = await import("../src/app").then(({ createApp }) => createApp(ctx.db, ctx.auth, { access: ctx.access, garminFetch: garmin as unknown as typeof fetch }));
    for (const app of [ctx.app, restarted]) {
      const res = await app.request("/api/garmin", { headers: { cookie: tim } });
      expect([res.status, await res.json()]).toEqual([502, { error: expect.stringContaining("New activities come tomorrow") }]);
    }
    expect(garmin).toHaveBeenCalledTimes(15);
    await ctx.db.update(schema.garminUsage).set({ day: "2020-01-01" });
    await ctx.db.update(schema.garminConnections).set({ usageDay: "2020-01-01" });
    expect((await send(tim, "GET")).status).toBe(200);
  });

  it("stops at the day's data too", async () => {
    await connect();
    watch.activities = [raw(2, "running", { notes: "x".repeat(3_000_000) })];
    expect((await get()).activities).toHaveLength(1);
    expect((await send(tim, "GET")).status).toBe(502);
  });

  it("says when the key no longer works, and a new one keeps the choices", async () => {
    await connect();
    await send(tim, "PUT", "/auto", { auto: false });
    await send(tim, "POST", "/answer", { skipped: ["1"] });
    watch.key = "new-key";
    watch.tokens.clear();
    expect(await get()).toMatchObject({ status: "expired", activities: [] });
    expect(await (await connect("new-key")).json()).toMatchObject({ status: "on", auto: false, started: true, activities: [] });
  });

  it("asks for a new key when the stored one can't be read", async () => {
    await connect();
    await ctx.db.update(schema.garminConnections).set({ key: "a.b.c" });
    expect((await get()).status).toBe("expired");
  });

  it("leaves Garmin alone after a 429 for as long as it asks, and says so", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    garmin.mockImplementationOnce(async () => new Response("error code: 1015", { status: 429, headers: { "retry-after": "60", server: "cloudflare" } }));
    for (let i = 0; i < 2; i++) {
      const res = await connect();
      expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([502, expect.stringMatching(/limiting requests .*in about a minute\.$/)]);
    }
    expect(garmin).toHaveBeenCalledTimes(1);
    const log = JSON.stringify(warned.mock.calls);
    expect(log).toMatch(/retry-after=60 server=cloudflare .*error code: 1015/);
    expect(log).not.toContain(KEY);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
    try {
      expect((await connect()).status).toBe(200);
    } finally {
      vi.useRealTimers();
      warned.mockRestore();
    }
  });

  it("a hiccup at Garmin isn't an expired key", async () => {
    await connect();
    watch.down = true;
    expect((await send(tim, "GET")).status).toBe(502);
  });

  it("leaves out what was turned down or already is a workout, also a deleted one", async () => {
    watch.activities = [raw(1, "running"), raw(2, "road_cycling"), raw(3, "hiking"), raw(4, "strength_training"), raw(5, "running", { duration: 0 }), { odd: true }];
    await connect();
    expect((await get()).activities.map((a) => a.id)).toEqual(["1", "2", "3"]);
    await send(tim, "POST", "/answer", { skipped: ["1"] });
    const [user] = await ctx.db.select().from(schema.garminConnections);
    await ctx.db.insert(schema.workouts).values({ id: crypto.randomUUID(), userId: user!.userId, startedAt: new Date(), garminActivityId: "2", deletedAt: new Date() });
    expect(await get()).toMatchObject({ started: true, activities: [{ id: "3" }] });
  });

  it("disconnecting forgets the key", async () => {
    await connect();
    expect((await send(tim, "DELETE")).status).toBe(200);
    expect(await ctx.db.select().from(schema.garminConnections)).toEqual([]);
    expect(await get()).toMatchObject({ status: "off" });
  });
});

describe("garminTypeSlug", () => {
  it("maps Garmin's types to activities and leaves out the rest", () => {
    const of = (...keys: string[]) => keys.map(garminTypeSlug);
    expect(new Set(of("running", "treadmill_running", "virtual_run"))).toEqual(new Set(["Running_Outdoor"]));
    expect(of("trail_running", "mountain_biking")).toEqual(["Trail_Running_Walking", "Mountain_Biking"]);
    expect(new Set(of("cycling", "road_cycling", "gravel_cycling", "virtual_ride"))).toEqual(new Set(["Bicycling"]));
    expect(new Set(of("walking", "casual_walking", "hiking"))).toEqual(new Set(["Walking_Outdoor"]));
    expect(of("lap_swimming", "swimming", "open_water_swimming")).toEqual(["Swimming_Pool", "Swimming_Pool", "Swimming_Open_Water"]);
    expect(new Set(of("cross_country_skiing_ws", "skate_skiing_ws", "classic_skiing"))).toEqual(new Set(["Cross_Country_Skiing"]));
    expect(of("roller_skiing")).toEqual(["Roller_Skiing"]);
    expect(new Set(of("motorcycling", "strength_training", "yoga", "horseback_riding", "resort_skiing", "backcountry_skiing_snowboarding_ws", "roller_skating", "multi_sport"))).toEqual(new Set([null]));
  });
});

describe("the proxy", () => {
  it("is asked for a tunnel, never sees the key, and isn't bypassed when it refuses", async () => {
    const seen: string[] = [];
    const proxy = createServer().on("connect", (req, socket) => {
      seen.push(`${req.method} ${req.url} ${JSON.stringify(req.rawHeaders)}`);
      socket.end("HTTP/1.1 407 Proxy Authentication Required\r\n\r\n");
    });
    await new Promise<void>((done) => proxy.listen(0, "127.0.0.1", done));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const garminFetch = proxiedFetch(`http://fixie:s3cret@127.0.0.1:${(proxy.address() as AddressInfo).port}`);
      const { app, signIn } = await setup("tim@example.com", "tim@example.com", () => ({ garminFetch }));
      const cookie = (await signIn("tim@example.com"))!;
      const res = await app.request("/api/garmin", { method: "PUT", headers: { cookie, "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ key: KEY }) });
      expect(res.status).toBe(502);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toContain("CONNECT personal.connectapi.garmin.com:443");
      expect(seen[0]).toContain(Buffer.from("fixie:s3cret").toString("base64"));
      expect(seen[0]).not.toContain(KEY);
      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).toContain("407");
      expect(logged).not.toMatch(/s3cret|garmin-key/);
    } finally {
      warn.mockRestore();
      proxy.close();
    }
  }, 30_000);
});
