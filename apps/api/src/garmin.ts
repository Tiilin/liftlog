import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { schema } from "@liftlog/db";
import { garminActivitySchema, garminAnswerRequestSchema, garminAutoRequestSchema, garminKeyRequestSchema, garminResponseSchema, garminTypeSlug, type GarminActivity, type GarminResponse } from "@liftlog/shared";
import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { fetch as undiciFetch, ProxyAgent } from "undici";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { createLimiter } from "./limit";

const { garminConnections, garminUsage, workouts } = schema;
type Vars = { Variables: { userId: string; email: string; name: string } };

/**
 * Activities from a Garmin watch (issue #192) through Garmin's Personal API: the user makes a key in
 * Garmin Connect and the server reads with it. Read-only and pull-only, and only when the app asks.
 * Docs: https://developer.garmin.com/gc-developer-program/personal/personal-faq/
 */
const HOST = "https://personal.connectapi.garmin.com";
const TOKEN_URL = `${HOST}/personalapitoken-service/personal-api/personal-api-key/token`;
const ACTIVITIES_URL = `${HOST}/activitylist-service/activities/search/activities`;
const DAY = 24 * 60 * 60_000;
const DAYS = 30;
/** Tokens last a day and are replaced an hour early, like Garmin's own client does. */
const TOKEN_MARGIN_MS = 60 * 60_000;
/** More than anyone turns down in the days that are asked for. */
const MAX_SKIPPED = 500;

/** Garmin refused the key: revoked, expired or never right. */
class KeyRefused extends Error {}
/** Garmin answers 429, for this server and not necessarily because of the key. */
class Limited extends Error {
  constructor(message: string, readonly until: number) {
    super(message);
  }
}
/** The day's requests are used up. */
class UsedUp extends Error {}
/**
 * The proxy's free plan has 500 requests and 100 MB a month (issue #208). It isn't known when its month starts,
 * so the limits are per day: 31 days in a row stay below both.
 */
const REQUESTS_PER_DAY = 15;
const BYTES_PER_DAY = 3_000_000;
/** The day's requests are shared equally between those who are connected, but it takes two to get anything: one for a token, one for the activities. */
const LEAST_PER_USER = 2;
/** New keys a user can try in a day; each costs a request or two. */
const KEYS_PER_DAY = 5;
/** Roughly what setting up a connection and the headers take, on top of the body. */
const BYTES_PER_REQUEST = 10_000;
/** How long to leave Garmin alone after a 429 that doesn't say, and at most. */
const PAUSE_MS = 15 * 60_000;
const MAX_PAUSE_MS = DAY;

/** The key and token are encrypted with a key derived from the server's secret, and tied to their user. */
function createVault(secret: string) {
  const key = Buffer.from(hkdfSync("sha256", secret, "", "liftlog garmin key", 32));
  return {
    seal(userId: string, text: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(userId));
      const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
    },
    /** Null when the server's secret has changed since: the user then needs to paste a key again. */
    open(userId: string, sealed: string): string | null {
      try {
        const [iv, tag, data] = sealed.split(".").map((s) => Buffer.from(s, "base64url")) as [Buffer, Buffer, Buffer];
        const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 }).setAAD(Buffer.from(userId)).setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}

const activityFromGarmin = z.object({
  activityId: z.number().int(),
  activityType: z.object({ typeKey: z.string() }),
  /** UTC, as "2026-12-27 08:12:00". */
  startTimeGMT: z.string(),
  distance: z.number().nullish(),
  duration: z.number().nullish(),
  elevationGain: z.number().nullish(),
  averageHR: z.number().nullish(),
});

/** Null for types Crosscut has no activity for, and for anything that doesn't look as expected. */
function toActivity(raw: unknown): GarminActivity | null {
  const a = activityFromGarmin.safeParse(raw).data;
  const slug = a && garminTypeSlug(a.activityType.typeKey);
  if (!slug) return null;
  const started = new Date(`${a.startTimeGMT.slice(0, 19).replace(" ", "T")}Z`);
  if (Number.isNaN(started.getTime())) return null;
  return (
    garminActivitySchema.safeParse({
      id: String(a.activityId),
      slug,
      startedAt: started.toISOString(),
      durationSeconds: Math.round(a.duration ?? 0),
      distanceM: Math.round(a.distance ?? 0) || null,
      avgHeartRate: Math.round(a.averageHR ?? 0) || null,
      climbM: a.elevationGain == null ? null : Math.round(a.elevationGain),
    }).data ?? null
  );
}

/** A fetch through a proxy. HTTPS is tunnelled, so the proxy can't read the key. */
export function proxiedFetch(proxyUrl: string): typeof fetch {
  const dispatcher = new ProxyAgent(proxyUrl);
  // Undici's own fetch: Node's has another version of undici inside, and the two don't always mix.
  return ((url: string, init: object) => undiciFetch(url, { ...init, dispatcher })) as unknown as typeof fetch;
}

/** Counts in the database, since the server's memory is lost whenever it sleeps. */
function createBudget(db: AnyDb) {
  const today = () => new Date().toISOString().slice(0, 10);
  /** Counts a request as the user's, or throws when their share of the day is used up. */
  async function takeShare(userId: string) {
    const share = Math.max(LEAST_PER_USER, Math.floor(REQUESTS_PER_DAY / Math.max(1, await db.$count(garminConnections))));
    const { usageDay, usageRequests } = garminConnections;
    const newDay = or(isNull(usageDay), ne(usageDay, today()));
    const taken = await db
      .update(garminConnections)
      .set({ usageDay: today(), usageRequests: sql`case when ${newDay} then 1 else ${usageRequests} + 1 end` })
      .where(and(eq(garminConnections.userId, userId), or(newDay, lt(usageRequests, share))))
      .returning({ userId: garminConnections.userId });
    if (taken.length === 0) throw new UsedUp("a user's share of the day's requests is used up");
  }

  return {
    /** Takes one request from the day's, or throws when there is none left. One statement, so two at once can't both get the last. */
    async take(userId: string | null) {
      if (userId) await takeShare(userId);
      const taken = await db
        .insert(garminUsage)
        .values({ day: today(), requests: 1, bytes: BYTES_PER_REQUEST })
        .onConflictDoUpdate({
          target: garminUsage.day,
          set: { requests: sql`${garminUsage.requests} + 1`, bytes: sql`${garminUsage.bytes} + ${BYTES_PER_REQUEST}` },
          setWhere: and(lt(garminUsage.requests, REQUESTS_PER_DAY), lt(garminUsage.bytes, BYTES_PER_DAY)),
        })
        .returning({ day: garminUsage.day });
      if (taken.length === 0) throw new UsedUp("the day's requests are used up");
    },
    /** The size after unpacking, which is at least what the proxy counts. */
    async add(bytes: number) {
      await db.update(garminUsage).set({ bytes: sql`${garminUsage.bytes} + ${bytes}` }).where(eq(garminUsage.day, today()));
    },
  };
}

function createGarminClient(fetchFn: typeof fetch, budget: ReturnType<typeof createBudget>) {
  let pausedUntil = 0;

  async function get(by: string | null, url: string, method: string, authorization: string): Promise<{ status: number; body: string }> {
    if (Date.now() < pausedUntil) throw new Limited("paused after a 429", pausedUntil);
    await budget.take(by);
    // Never follow a redirect: the key must not travel anywhere else.
    const res = await fetchFn(url, { method, headers: { accept: "*/*", authorization, "user-agent": "Crosscut/1.0" }, redirect: "error", signal: AbortSignal.timeout(15_000) });
    const body = await res.text();
    await budget.add(Buffer.byteLength(body));
    if (res.status !== 429) return { status: res.status, body };
    const seconds = Number(res.headers.get("retry-after"));
    pausedUntil = Date.now() + (seconds > 0 ? Math.min(seconds * 1000, MAX_PAUSE_MS) : PAUSE_MS);
    // Tells a limit at Garmin from one at Cloudflare in front of it. The request is left out: it has the key.
    const about = ["retry-after", "server", "cf-mitigated", "cf-ray", "content-type"].map((h) => `${h}=${res.headers.get(h) ?? "-"}`).join(" ");
    const code = /error code: \d+/i.exec(body)?.[0] ?? "no error code";
    throw new Limited(`HTTP 429 from ${new URL(url).pathname}: ${about} (${code})`, pausedUntil);
  }

  async function newToken(by: string | null, key: string): Promise<string> {
    const res = await get(by, TOKEN_URL, "POST", `ApiKey ${key}`);
    if (res.status === 401 || res.status === 403) throw new KeyRefused();
    if (res.status !== 200) throw new Error(`Garmin token: HTTP ${res.status}`);
    return res.body.trim();
  }

  return {
    /** `by` is whose share of the day's requests to use, null for a key that isn't saved yet. `saved` is the token from last time; `keep` gets a new one as soon as there is one, since Garmin limits how many it gives out. */
    async activities(by: string | null, key: string, saved: string | null, keep: (token: string) => Promise<unknown>): Promise<GarminActivity[]> {
      const fresh = async () => {
        const token = await newToken(by, key);
        await keep(token);
        return token;
      };
      const cached = saved && expiryOf(saved) - Date.now() > TOKEN_MARGIN_MS ? saved : null;
      // Garmin's dates are the watch's local ones, so ask for a day more on the late side.
      const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
      const url = `${ACTIVITIES_URL}?startDate=${day(-DAYS)}&endDate=${day(1)}`;
      let res = await get(by, url, "GET", `Bearer ${cached ?? (await fresh())}`);
      if (res.status === 401 && cached) res = await get(by, url, "GET", `Bearer ${await fresh()}`);
      if (res.status === 401) throw new KeyRefused();
      if (res.status !== 200) throw new Error(`Garmin activities: HTTP ${res.status}`);
      return z.array(z.unknown()).parse(JSON.parse(res.body)).flatMap((a) => toActivity(a) ?? []);
    },
  };
}

/** The token is a JWT with its own expiry; one that can't be read counts as expired the next time. */
function expiryOf(token: string): number {
  try {
    return z.object({ exp: z.number() }).parse(JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8"))).exp * 1000;
  } catch {
    return 0;
  }
}

/** For every signed-in user, each with a key of their own (issue #193). */
export function createGarminRoutes(db: AnyDb, secret: string, fetchFn: typeof fetch = fetch) {
  const app = new Hono<Vars>();
  const vault = createVault(secret);
  const mayTryKey = createLimiter(KEYS_PER_DAY, DAY);
  const garmin = createGarminClient(fetchFn, createBudget(db));
  const nothing: GarminResponse = { status: "off", auto: true, started: false, activities: [] };
  const TRY_LATER = "Couldn't reach Garmin right now. Try again in a moment.";
  const refusal = (err: unknown) => {
    if (err instanceof UsedUp) return "That's all the times Crosscut can ask Garmin today. New activities come tomorrow.";
    if (!(err instanceof Limited)) return TRY_LATER;
    const minutes = Math.max(1, Math.ceil((err.until - Date.now()) / 60_000));
    const wait = minutes > 90 ? `${Math.ceil(minutes / 60)} hours` : minutes === 1 ? "a minute" : `${minutes} minutes`;
    return `Garmin is limiting requests from Crosscut right now. Your key may be fine: try again in about ${wait}.`;
  };
  /** The message only: the request it came from carries the key. */
  const warn = (err: unknown) => {
    if (!(err instanceof Error)) return console.warn("garmin failed: unknown error");
    // What went wrong on the way, such as a proxy that refused, is in the innermost cause.
    let cause: Error = err;
    while (cause.cause instanceof Error) cause = cause.cause;
    console.warn("garmin failed:", err.message, cause === err ? "" : `(${cause.message})`);
  };

  const connection = async (userId: string) => (await db.select().from(garminConnections).where(eq(garminConnections.userId, userId)))[0];

  /** Leaves out what the user has already answered, or has as a workout, deleted ones included. */
  async function answer(userId: string, activities: GarminActivity[]): Promise<GarminResponse> {
    const row = (await connection(userId))!;
    const ids = activities.map((a) => a.id);
    const have = ids.length ? await db.select({ id: workouts.garminActivityId }).from(workouts).where(and(eq(workouts.userId, userId), inArray(workouts.garminActivityId, ids))) : [];
    const done = new Set([...row.skipped, ...have.map((w) => w.id)]);
    return garminResponseSchema.parse({ status: "on", auto: row.auto, started: row.startedAt !== null, activities: activities.filter((a) => !done.has(a.id)) });
  }

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const row = await connection(userId);
    if (!row) return c.json(nothing);
    try {
      const key = vault.open(userId, row.key);
      if (key === null) throw new KeyRefused();
      return c.json(await answer(userId, await garmin.activities(userId, key, row.token && vault.open(userId, row.token), (token) =>
        // Not if the key was replaced or removed meanwhile.
        db.update(garminConnections).set({ token: vault.seal(userId, token) }).where(and(eq(garminConnections.userId, userId), eq(garminConnections.key, row.key))))));
    } catch (err) {
      if (err instanceof KeyRefused) return c.json({ status: "expired", auto: row.auto, started: row.startedAt !== null, activities: [] } satisfies GarminResponse);
      warn(err);
      return c.json({ error: refusal(err) }, 502);
    }
  });

  /** Connects, or replaces the key. It is tried on Garmin before it is saved. */
  app.put("/", async (c) => {
    const body = garminKeyRequestSchema.safeParse(await c.req.json().catch(() => null));
    // A key with spaces or line breaks inside can't be sent, so it can't be right either.
    if (!body.success || !/^[\x21-\x7e]+$/.test(body.data.key)) return c.json({ error: "That doesn't look like a Garmin key. Copy it again and try once more." }, 400);
    const userId = c.get("userId");
    if (!mayTryKey(userId)) return c.json({ error: "That's a lot of keys for one day. Try again tomorrow." }, 429);
    let fetched: string | null = null;
    let activities: GarminActivity[] = [];
    try {
      activities = await garmin.activities(null, body.data.key, null, async (token) => (fetched = token));
    } catch (err) {
      if (err instanceof KeyRefused) return c.json({ error: "Garmin didn't accept the key. Copy it again and try once more." }, 400);
      warn(err);
      // With a token the key is right, so keep both: the activities come at the next check.
      if (!fetched) return c.json({ error: refusal(err) }, 502);
    }
    const saved = { key: vault.seal(userId, body.data.key), token: fetched && vault.seal(userId, fetched) };
    await db.insert(garminConnections).values({ userId, ...saved }).onConflictDoUpdate({ target: garminConnections.userId, set: { ...saved, updatedAt: new Date() } });
    return c.json(await answer(userId, activities));
  });

  app.delete("/", async (c) => {
    await db.delete(garminConnections).where(eq(garminConnections.userId, c.get("userId")));
    return c.json({ ok: true });
  });

  app.put("/auto", async (c) => {
    const body = garminAutoRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid body" }, 400);
    await db.update(garminConnections).set({ auto: body.data.auto, updatedAt: new Date() }).where(eq(garminConnections.userId, c.get("userId")));
    return c.json({ ok: true });
  });

  app.post("/answer", async (c) => {
    const body = garminAnswerRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid body" }, 400);
    const userId = c.get("userId");
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(garminConnections).where(eq(garminConnections.userId, userId)).for("update");
      if (!row) return;
      const skipped = [...new Set([...row.skipped, ...body.data.skipped])].slice(-MAX_SKIPPED);
      await tx.update(garminConnections).set({ skipped, startedAt: row.startedAt ?? new Date(), updatedAt: new Date() }).where(eq(garminConnections.userId, userId));
    });
    return c.json({ ok: true });
  });

  return app;
}
