import { upsertLibraryExercises } from "@liftlog/db";
import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { connectedAppsResponseSchema, syncPullResponseSchema } from "@liftlog/shared";
import { MAX_RESULT_BYTES } from "../src/mcp/server";
import { beforeAll, describe, expect, it } from "vitest";
import { ORIGIN, setup, SQUAT_ID } from "./helpers";

/**
 * End-to-end: an MCP client registers itself (DCR), the user signs in and
 * consents, the client exchanges the code (PKCE) for a token bound to the MCP
 * resource, then calls tools. Routines created via MCP reach the app via sync.
 */

let ctx: Awaited<ReturnType<typeof setup>>;
let cookie: string;
const REDIRECT = "https://claude.example/api/mcp/auth_callback";
const RESOURCE = `${ORIGIN}/api/mcp`;

const b64url = (b: Buffer) => b.toString("base64url");

async function authorize(scope: string, grantedScope?: string): Promise<string> {
  const reg = await ctx.app.request("/api/auth/oauth2/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Test MCP client", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
  });
  if (reg.status >= 300) throw new Error(`register ${reg.status}: ${await reg.clone().text()}`);
  const { client_id } = (await reg.json()) as { client_id: string };

  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const q = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: REDIRECT,
    scope,
    state: "xyz",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: RESOURCE,
  });

  // Signed-in user hits authorize → sent to our consent page with a signed query.
  const auth = await ctx.app.request(`/api/auth/oauth2/authorize?${q}`, { headers: { cookie } });
  const consentUrl = new URL(auth.headers.get("location")!, ORIGIN);
  expect(consentUrl.pathname).toBe("/oauth/consent");

  const consent = await ctx.app.request("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { cookie, "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ accept: true, ...(grantedScope ? { scope: grantedScope } : {}), oauth_query: consentUrl.search.slice(1) }),
  });
  const { url } = (await consent.json()) as { url: string };
  const code = new URL(url).searchParams.get("code")!;
  expect(code).toBeTruthy();

  const token = await ctx.app.request("/api/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id, code_verifier: verifier, resource: RESOURCE }),
  });
  const body = (await token.json()) as { access_token: string };
  expect(body.access_token.split(".")).toHaveLength(3); // JWT bound to the resource
  return body.access_token;
}

async function connect(token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(RESOURCE), {
    fetch: async (input, init) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      const headers = new Headers(init?.headers);
      headers.set("authorization", `Bearer ${token}`);
      return ctx.app.request(u.pathname + u.search, { ...init, headers });
    },
  });
  await client.connect(transport);
  return client;
}

const text = (r: { content: unknown }) => JSON.parse((r.content as { text: string }[])[0]!.text);

beforeAll(async () => {
  ctx = await setup();
  cookie = (await ctx.signIn("tim@example.com"))!;
}, 30_000);

describe("mcp", () => {
  it("rejects requests without a token, pointing to resource metadata", async () => {
    const res = await ctx.app.request("/api/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`);
    // Clients request exactly the challenged scopes, so both must be named.
    expect(res.headers.get("www-authenticate")).toContain('scope="liftlog:read liftlog:write"');
    const meta = await ctx.app.request("/.well-known/oauth-protected-resource/api/mcp");
    expect(await meta.json()).toMatchObject({ resource: RESOURCE, authorization_servers: [`${ORIGIN}/api/auth`] });
  });

  it("lets an authorized client read data and create a routine that syncs to the app", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const tools = (await client.listTools()).tools.map((t) => t.name);
    expect(tools).toEqual(expect.arrayContaining(["search_exercises", "get_exercise_progress", "training_summary", "create_routine"]));

    const found = text(await client.callTool({ name: "search_exercises", arguments: { query: "squat" } }));
    expect(found[0]).toMatchObject({ exerciseId: SQUAT_ID, name: "Barbell Squat" });

    await upsertLibraryExercises(ctx.db, [
      { id: "22222222-2222-5222-8222-222222222222", slug: "Yoga_Warrior_II", name: "Warrior II (Virabhadrasana II)", category: "yoga", trackingType: "duration", pregnancyFriendly: true },
      { id: "33333333-3333-5333-8333-333333333333", slug: "Calisthenics_Front_Lever", name: "Front Lever", category: "strength", trackingType: "duration", calisthenics: true },
      { id: "44444444-4444-5444-8444-444444444444", slug: "Wall_Ball", name: "Wall Ball", category: "strength", crossfit: true },
    ]);
    const calisthenics = text(await client.callTool({ name: "search_exercises", arguments: { calisthenics: true } }));
    expect(calisthenics).toEqual([expect.objectContaining({ name: "Front Lever", category: "strength", calisthenics: true })]);
    const crossfit = text(await client.callTool({ name: "search_exercises", arguments: { crossfit: true } }));
    expect(crossfit).toEqual([expect.objectContaining({ name: "Wall Ball", crossfit: true })]);
    const safe = text(await client.callTool({ name: "search_exercises", arguments: { pregnancyFriendly: true } }));
    expect(safe).toEqual([expect.objectContaining({ name: "Warrior II (Virabhadrasana II)", category: "yoga", pregnancyFriendly: true })]);
    expect(text(await client.callTool({ name: "search_exercises", arguments: { category: "yoga" } }))).toHaveLength(1);

    const created = text(
      await client.callTool({
        name: "create_routine",
        arguments: {
          name: "Legs (from Claude)",
          variantsEnabled: true,
          alternation: "per_session",
          exercises: [{ exerciseId: SQUAT_ID, heavy: { sets: 5, reps: 5, weightKg: 100 } }],
        },
      }),
    );
    expect(created.exercises[0]).toMatchObject({ heavy: { sets: 5, reps: 5, weightKg: 100 }, light: { sets: 5, reps: 8, weightKg: 75 } });

    // The phone's next sync pulls the new routine.
    const pull = syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie } })).json());
    expect(pull.changes.routines.map((r) => r.name)).toContain("Legs (from Claude)");
    expect(pull.changes.routineExerciseTargets).toHaveLength(2);

    const bad = await client.callTool({ name: "create_routine", arguments: { name: "x", exercises: [{ exerciseId: "00000000-0000-4000-8000-000000000000", heavy: { sets: 1, reps: 1 } }] } });
    expect(bad.isError).toBe(true);
  });

  it("reads body weights pushed from the app, and their change in training_summary", async () => {
    const ts = { userId: "x", createdAt: "2026-12-01T07:00:00.000Z", updatedAt: "2026-12-01T07:00:00.000Z", deletedAt: null };
    const rows = [
      { id: "dddddddd-0000-4000-8000-000000000001", measuredAt: "2026-12-01T07:00:00.000Z", weightKg: 84.2, notes: null, ...ts },
      { id: "dddddddd-0000-4000-8000-000000000002", measuredAt: "2026-12-15T07:00:00.000Z", weightKg: 83.1, notes: "After run", ...ts },
      { id: "dddddddd-0000-4000-8000-000000000003", measuredAt: "2026-12-10T07:00:00.000Z", weightKg: 99, notes: null, ...ts, deletedAt: "2026-12-11T00:00:00.000Z" },
    ];
    const pushed = await ctx.app.request("/api/sync/push", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ changes: { bodyWeights: rows } }),
    });
    expect(pushed.status).toBe(200);

    const client = await connect(await authorize("openid offline_access liftlog:read"));
    expect((await client.listTools()).tools.map((t) => t.name)).toContain("list_body_weights");
    expect(text(await client.callTool({ name: "list_body_weights", arguments: {} }))).toEqual([
      { date: "2026-12-15T07:00:00.000Z", weightKg: 83.1, notes: "After run" },
      { date: "2026-12-01T07:00:00.000Z", weightKg: 84.2 },
    ]);
    expect(text(await client.callTool({ name: "list_body_weights", arguments: { from: "2026-12-10" } }))).toHaveLength(1);

    const summary = text(await client.callTool({ name: "training_summary", arguments: { from: "2026-12-01", to: "2026-12-31" } }));
    expect(summary.bodyWeight).toEqual({ weighIns: 2, firstKg: 84.2, firstDate: "2026-12-01", lastKg: 83.1, lastDate: "2026-12-15", changeKg: -1.1 });
  });

  it("logs a forgotten workout that syncs to the app, and refuses a duplicate or a future one", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const args = {
      startedAt: "2026-12-17T18:30:00+01:00",
      durationMinutes: 50,
      notes: "Legs, logged afterwards",
      exercises: [{ exerciseId: SQUAT_ID, sets: [{ type: "warmup", weightKg: 60, reps: 8 }, { weightKg: 100, reps: 5, rpe: 8 }, { weightKg: 100, reps: 5 }] }],
    };
    const logged = text(await client.callTool({ name: "log_workout", arguments: args }));
    expect(logged).toMatchObject({ startedAt: "2026-12-17T17:30:00.000Z", finishedAt: "2026-12-17T18:20:00.000Z", exercises: 1, sets: 3, volumeKg: 1000 });

    const pull = syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie } })).json());
    expect(pull.changes.workouts.find((w) => w.id === logged.workoutId)).toMatchObject({ notes: "Legs, logged afterwards", finishedAt: "2026-12-17T18:20:00.000Z" });
    expect(pull.changes.workoutSets.filter((st) => st.completedAt === "2026-12-17T18:20:00.000Z").map((st) => st.setType)).toEqual(["warmup", "normal", "normal"]);

    const summary = text(await client.callTool({ name: "training_summary", arguments: { from: "2026-12-17", to: "2026-12-17" } }));
    expect(summary.workingSetsPerMuscleGroup).toEqual({ shoulders: 0, chest: 0, core: 0, legs: 2, back: 0, arms: 0 });

    const again = await client.callTool({ name: "log_workout", arguments: { ...args, startedAt: "2026-12-17T18:30:40+01:00" } });
    expect(again.isError).toBe(true);
    const future = await client.callTool({ name: "log_workout", arguments: { ...args, startedAt: "2099-01-01T10:00:00Z" } });
    expect(future.isError).toBe(true);
  });

  it("tells what a WOD was and how it went", async () => {
    const row = {
      id: "eeeeeeee-0000-4000-8000-0000000000aa", userId: "x", routineId: null, variant: null, notes: null, startedAt: "2026-11-03T18:00:00.000Z", finishedAt: "2026-11-03T18:04:32.000Z", createdAt: "2026-11-03T18:00:00.000Z", updatedAt: "2026-11-03T18:05:00.000Z", deletedAt: null,
      wod: {
        id: "fran", name: "Fran", format: "time", minutes: null, rounds: 3, scheme: [21, 15, 9], alternate: false, level: "rx", day: null, result: { seconds: 272, rounds: 0, reps: 0, parts: null, splits: [] },
        moves: [{ slug: "Barbell_Thruster", name: "Thrusters", amount: null, unit: "reps", kg: 42.5 }, { slug: "Pullups", name: "Pull-ups", amount: null, unit: "reps", kg: null }],
      },
    };
    await ctx.app.request("/api/sync/push", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ changes: { workouts: [row] } }) });
    const client = await connect(await authorize("openid offline_access liftlog:read"));
    const wod = { name: "Fran", format: "21-15-9 for time", level: "rx", moves: ["Thrusters 42.5 kg", "Pull-ups"], result: "4:32" };
    expect(text(await client.callTool({ name: "list_workouts", arguments: { from: "2026-11-03", to: "2026-11-03" } }))).toMatchObject([{ wod, exercises: [] }]);
    expect(text(await client.callTool({ name: "get_workout", arguments: { workoutId: row.id } }))).toMatchObject({ wod });
  });

  it("tells what a session is made of and how each part went, and leaves changing it to the app", async () => {
    const id = (n: number) => `eeeeeeee-1111-4000-8000-${String(n).padStart(12, "0")}`;
    const ts = { userId: "x", createdAt: "2026-11-05T18:00:00.000Z", updatedAt: "2026-11-05T19:00:00.000Z", deletedAt: null };
    const base = { notes: null, variantsEnabled: false, alternation: "weekly", heavyWeekParity: "even", ...ts };
    const circuit = { rounds: 2, clock: null, between: 0, moves: [{ exerciseId: SQUAT_ID, name: "Squat", amount: 10, unit: "reps", kg: 20 }] };
    const parts = [
      { id: id(1), kind: "warmup", name: "Warm-up", minutes: 5, items: [{ slug: null, name: "Easy rowing", amount: 3, unit: "min" }] },
      { id: id(2), kind: "strength", name: "Old name", minutes: null, routineId: id(10) },
      { id: id(3), kind: "circuit", name: "Core", minutes: null, circuit },
      { id: id(4), kind: "yoga", name: "Yoga", minutes: null, yoga: { style: "yin", focus: "hips", minutes: 10, level: "beginner", mix: 0, steps: [false, true].map((other) => ({ exerciseId: SQUAT_ID, slug: "Yoga_Low_Lunge", name: "Low Lunge", block: "On the floor", into: 20, hold: 60, other })) } },
    ];
    const changes = {
      routines: [{ id: id(10), name: "Squat day", ...base }, { id: id(11), name: "Saturday", type: "session", parts, ...base }],
      workouts: [{ id: id(20), routineId: id(11), variant: null, notes: null, startedAt: "2026-11-05T18:00:00.000Z", finishedAt: "2026-11-05T19:00:00.000Z", session: { name: "Saturday", parts: [{ ...parts[0], state: "skipped" }, { ...parts[1], state: "done" }, { ...parts[2], state: "done", seconds: 125 }] }, ...ts }],
      workoutExercises: [2, 3].map((n) => ({ id: id(20 + n), workoutId: id(20), exerciseId: SQUAT_ID, position: n, notes: null, partId: id(n), ...ts })),
      workoutSets: [[22, 0], [23, 0], [23, 1]].map(([we, position], i) => ({ id: id(30 + i), workoutExerciseId: id(we!), position, setType: "normal", weightKg: 20, reps: 10, durationSeconds: null, distanceM: null, rpe: null, completedAt: "2026-11-05T18:30:00.000Z", ...ts })),
    };
    expect((await ctx.app.request("/api/sync/push", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ changes }) })).status).toBe(200);
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const saved = (text(await client.callTool({ name: "list_routines", arguments: {} })) as { routineId: string }[]).find((r) => r.routineId === id(11));
    expect(saved).toMatchObject({
      type: "session",
      parts: [{ kind: "warmup", items: ["Easy rowing, 3 min"] }, { kind: "strength", routineId: id(10), name: "Squat day" }, { kind: "circuit", circuit: "2 rounds · 1 exercise · by reps", moves: ["Squat, 10 reps · 20 kg"] }, { kind: "yoga", yoga: "yin, 10 min", poses: ["Low Lunge"] }],
    });
    const [w] = text(await client.callTool({ name: "list_workouts", arguments: { from: "2026-11-05", to: "2026-11-05" } })) as unknown[];
    expect(w).toMatchObject({
      session: { name: "Saturday", parts: [{ name: "Warm-up", state: "skipped" }, { state: "done", result: "1 set" }, { name: "Core", result: "2 rounds in 2:05" }] },
      exercises: [{ part: "Old name" }, { part: "Core", sets: [expect.any(String), expect.any(String)] }],
    });
    const refused = await client.callTool({ name: "update_routine", arguments: { routineId: id(11), name: "Mine", exercises: [{ exerciseId: SQUAT_ID, heavy: { sets: 3 } }] } });
    expect(refused.isError).toBe(true);
  });

  it("reads exercises the way the user logs them (their own Log as choice)", async () => {
    const PULL_UP = "33333333-3333-5333-8333-333333333333";
    await upsertLibraryExercises(ctx.db, [{ id: PULL_UP, slug: "Weighted_Pull_Up", name: "Weighted Pull Up", category: "strength", trackingType: "weight_reps" }]);
    const ts = { userId: "x", createdAt: "2026-12-01T07:00:00.000Z", deletedAt: null };
    const pushed = await ctx.app.request("/api/sync/push", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        changes: {
          exercisePrefs: [
            // Two devices each made a row; the newest one wins.
            { id: "eeeeeeee-0000-4000-8000-000000000001", exerciseId: PULL_UP, trackingType: "duration", ...ts, updatedAt: "2026-12-01T07:00:00.000Z" },
            { id: "eeeeeeee-0000-4000-8000-000000000002", exerciseId: PULL_UP, trackingType: "reps_only", ...ts, updatedAt: "2026-12-02T07:00:00.000Z" },
          ],
        },
      }),
    });
    expect(pushed.status).toBe(200);

    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const logged = text(
      await client.callTool({ name: "log_workout", arguments: { startedAt: "2026-12-10T18:00:00Z", durationMinutes: 30, exercises: [{ exerciseId: PULL_UP, sets: [{ reps: 8 }, { reps: 10 }] }] } }),
    );

    expect(text(await client.callTool({ name: "get_exercise", arguments: { exerciseId: PULL_UP } }))).toMatchObject({ trackingType: "reps_only" });
    expect(text(await client.callTool({ name: "search_exercises", arguments: { query: "weighted pull" } }))[0]).toMatchObject({ trackingType: "reps_only" });

    const progress = text(await client.callTool({ name: "get_exercise_progress", arguments: { exerciseId: PULL_UP } }));
    expect(progress).toMatchObject({ trackingType: "reps_only", best: { bestReps: 10, totalReps: 18 } });
    expect(progress.sessions[0].sets).toEqual(["8 reps", "10 reps"]);

    const workouts = text(await client.callTool({ name: "list_workouts", arguments: { from: "2026-12-10", to: "2026-12-10" } }));
    expect(workouts.find((w: { workoutId: string }) => w.workoutId === logged.workoutId).exercises[0].sets).toEqual(["8 reps", "10 reps"]);
  });

  it("creates routines with timed targets (plank, cardio)", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const created = text(
      await client.callTool({
        name: "create_routine",
        arguments: {
          name: "Core and cardio",
          variantsEnabled: true,
          exercises: [{ exerciseId: SQUAT_ID, heavy: { sets: 1, durationSeconds: 1800, distanceM: 8000 } }],
        },
      }),
    );
    expect(created.exercises[0]).toMatchObject({
      heavy: { sets: 1, reps: null, durationSeconds: 1800, distanceM: 8000 },
      light: { sets: 1, durationSeconds: 1350, distanceM: 6000 },
    });
  });

  it("plans sets one by one (warm-ups, rep ranges) and reads them back the way they are written", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const setList = [
      { type: "warmup", reps: 8, weightKg: 50 },
      { type: "normal", reps: 5, repsMax: 8, weightKg: 100 },
      { type: "normal", reps: 5, repsMax: 8, weightKg: 100 },
    ];
    const created = text(
      await client.callTool({ name: "create_routine", arguments: { name: "Planned", variantsEnabled: true, exercises: [{ exerciseId: SQUAT_ID, heavy: { sets: 3, setList } }] } }),
    );
    expect(created.exercises[0].heavy).toEqual({ sets: 2, reps: 5, weightKg: 100, setList });
    expect(created.exercises[0].light.setList[1]).toEqual({ type: "normal", reps: 8, repsMax: 13, weightKg: 75 });
  });

  it("creates weight & distance targets (carries): light days go lighter over the same distance", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const created = text(
      await client.callTool({
        name: "create_routine",
        arguments: { name: "Carries", variantsEnabled: true, exercises: [{ exerciseId: SQUAT_ID, heavy: { sets: 3, weightKg: 60, distanceM: 20 } }] },
      }),
    );
    expect(created.exercises[0]).toMatchObject({ heavy: { sets: 3, reps: null, weightKg: 60, distanceM: 20 }, light: { sets: 3, weightKg: 45, distanceM: 20 } });
  });

  it("creates routines with notes and supersets that sync to the app", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const created = text(
      await client.callTool({
        name: "create_routine",
        arguments: {
          name: "Supersets",
          notes: "Warm up: row",
          exercises: [
            { exerciseId: SQUAT_ID, notes: "Pause at the bottom", supersetGroup: 4, restSeconds: 30, heavy: { sets: 3, reps: 8 } },
            { exerciseId: SQUAT_ID, supersetGroup: 4, heavy: { sets: 3, reps: 8 } },
            { exerciseId: SQUAT_ID, supersetGroup: 9, heavy: { sets: 1, reps: 1 } },
          ],
        },
      }),
    );
    expect(created.notes).toBe("Warm up: row");
    expect(created.exercises.map((e: { notes?: string; supersetGroup?: number }) => [e.notes ?? null, e.supersetGroup ?? null])).toEqual([
      ["Pause at the bottom", 1],
      [null, 1],
      [null, null], // a single-exercise "superset" is dropped
    ]);
    expect(created.exercises[0].restSeconds).toBe(30);

    const pull = syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie } })).json());
    const rows = pull.changes.routineExercises.filter((r) => r.routineId === created.routineId).sort((a, b) => a.position - b.position);
    expect(rows.map((r) => [r.notes, r.supersetGroup])).toEqual([["Pause at the bottom", 1], [null, 1], [null, null]]);
  });

  it("creates routines with heavy-only and light-only exercises", async () => {
    const client = await connect(await authorize("openid offline_access liftlog:read liftlog:write"));
    const created = text(
      await client.callTool({
        name: "create_routine",
        arguments: {
          name: "Legs",
          variantsEnabled: true,
          exercises: [
            { exerciseId: SQUAT_ID, onlyOn: "heavy", heavy: { sets: 5, reps: 5, weightKg: 100 } },
            { exerciseId: SQUAT_ID, heavy: { sets: 3, reps: 8, weightKg: 60 } },
            { exerciseId: SQUAT_ID, onlyOn: "light", heavy: { sets: 3, reps: 12, weightKg: 40 } },
          ],
        },
      }),
    );
    expect(created.exercises.map((e: { onlyOn?: string }) => e.onlyOn ?? null)).toEqual(["heavy", null, "light"]);
    const pull = syncPullResponseSchema.parse(await (await ctx.app.request("/api/sync/pull", { headers: { cookie } })).json());
    const rows = pull.changes.routineExercises.filter((r) => r.routineId === created.routineId).sort((a, b) => a.position - b.position);
    expect(rows.map((r) => r.variant)).toEqual(["heavy", null, "light"]);
  });

  it("lists the connected app and disconnecting revokes access immediately", async () => {
    const token = await authorize("openid liftlog:read");
    const client = await connect(token);
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);

    const list = connectedAppsResponseSchema.parse(await (await ctx.app.request("/api/connected-apps", { headers: { cookie } })).json());
    expect(list.apps.map((a) => a.name)).toContain("Test MCP client");

    for (const a of list.apps) await ctx.app.request(`/api/connected-apps/${encodeURIComponent(a.clientId)}`, { method: "DELETE", headers: { cookie } });
    const after = connectedAppsResponseSchema.parse(await (await ctx.app.request("/api/connected-apps", { headers: { cookie } })).json());
    expect(after.apps).toEqual([]);

    // The still-unexpired JWT is refused.
    const res = await ctx.app.request("/api/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(res.status).toBe(401);
  });

  it("keeps tool results compact and within the size cap", async () => {
    const client = await connect(await authorize("openid liftlog:read"));
    const r = await client.callTool({ name: "search_exercises", arguments: { query: "squat" } });
    const raw = (r.content as { text: string }[])[0]!.text;
    expect(raw).not.toContain("\n");
    expect(r.structuredContent).toBeUndefined();
    expect(raw.length).toBeLessThan(MAX_RESULT_BYTES);
  });

  it("the user can grant less than the app asked for", async () => {
    const client = await connect(await authorize("openid liftlog:read liftlog:write", "openid liftlog:read"));
    const tools = (await client.listTools()).tools.map((t) => t.name);
    expect(tools).toContain("list_routines");
    expect(tools).not.toContain("create_routine");
    expect(tools).not.toContain("log_workout");
  });

  it("read-only consent gets no write tools", async () => {
    const client = await connect(await authorize("openid liftlog:read"));
    const tools = (await client.listTools()).tools.map((t) => t.name);
    expect(tools).toContain("list_workouts");
    expect(tools).not.toContain("create_routine");
  });
});
