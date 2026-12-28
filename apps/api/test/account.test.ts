import { schema } from "@liftlog/db";
import { exerciseListResponseSchema, FORMER_FRIEND, friendsResponseSchema, syncPullResponseSchema, type SyncChanges } from "@liftlog/shared";
import { eq, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import { getExercise } from "../src/mcp/data";
import { ORIGIN, setup, SQUAT_ID } from "./helpers";

const uuid = (n: number) => `dddddddd-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ROUTINE, SHARED_EX, LOGGED_EX, UNUSED_EX, ANNA_WORKOUT, TIM_WORKOUT, SECOND, OWN_ROUTINE] = [1, 2, 3, 4, 5, 6, 7, 8].map(uuid) as [string, string, string, string, string, string, string, string];
const AT = "2026-12-17T10:00:00.000Z";
const ts = { userId: "x", createdAt: AT, updatedAt: AT, deletedAt: null };
const empty = (): SyncChanges => ({ routines: [], routineExercises: [], routineExerciseTargets: [], workouts: [], workoutExercises: [], workoutSets: [], exercisePrefs: [], bodyWeights: [], exerciseGoals: [], places: [], wods: [] });

let ctx: Awaited<ReturnType<typeof setup>>;
const users: Record<"tim" | "anna" | "bo", { cookie: string; id: string }> = {} as never;

const send = (cookie: string, method: string, path: string, body?: unknown) =>
  ctx.app.request(path, { method, headers: { cookie, "content-type": "application/json", origin: ORIGIN }, body: body === undefined ? undefined : JSON.stringify(body) });
const push = async (cookie: string, changes: Partial<SyncChanges>) => {
  const res = await send(cookie, "POST", "/api/sync/push", { changes: { ...empty(), ...changes } });
  expect(res.status).toBe(200);
};
const pull = async (cookie: string, since?: string) =>
  syncPullResponseSchema.parse(await (await send(cookie, "GET", `/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ""}`)).json());
const workout = (id: string, extra: object = {}) => ({ id, routineId: null, name: "Push", variant: null, startedAt: AT, finishedAt: "2026-12-17T11:00:00.000Z", notes: null, partnerUserId: null, partnerName: null, morePartners: null, ...ts, ...extra }) as unknown as SyncChanges["workouts"][number];
const logged = (id: string, workoutId: string, exerciseId: string) => ({ id, workoutId, exerciseId, position: 0, notes: null, supersetGroup: null, ...ts }) as unknown as SyncChanges["workoutExercises"][number];
const inRoutine = (id: string, routineId: string, exerciseId: string) => ({ id, routineId, exerciseId, position: 0, restSeconds: null, notes: null, supersetGroup: null, variant: null, ...ts });
const routine = (id: string) => ({ id, name: "Push day", notes: null, variantsEnabled: false, alternation: "weekly" as const, heavyWeekParity: "even" as const, ...ts });

async function deleteTim() {
  const code = (await ctx.getCode("tim@example.com"))!;
  return send(users.tim.cookie, "DELETE", "/api/me", { code });
}

beforeEach(async () => {
  ctx = await setup("tim@example.com, anna@example.com, bo@example.com");
  for (const who of ["tim", "anna", "bo"] as const) {
    const cookie = (await ctx.signIn(`${who}@example.com`))!;
    const [row] = await ctx.db.select().from(schema.user).where(eq(schema.user.email, `${who}@example.com`));
    users[who] = { cookie, id: row!.id };
  }
  await send(users.tim.cookie, "POST", "/api/friends/requests", { email: "anna@example.com" });
  const { incoming } = friendsResponseSchema.parse(await (await send(users.anna.cookie, "GET", "/api/friends")).json());
  await send(users.anna.cookie, "POST", `/api/friends/requests/${incoming[0]!.id}/accept`);
  await ctx.db.insert(schema.exercises).values(
    [SHARED_EX, LOGGED_EX, UNUSED_EX].map((id, i) => ({ id, slug: `tims-${i}`, name: `Tim's ${i}`, category: "strength", isCustom: true, ownerId: users.tim.id })),
  );
}, 30_000);

describe("email codes", () => {
  const signIn = (email: string, otp: string) => send("", "POST", "/api/auth/sign-in/email-otp", { email, otp });

  it("signs in with the emailed code, once", async () => {
    const code = (await ctx.getCode("tim@example.com"))!;
    expect(code).toMatch(/^\d{6}$/);
    const wrong = await signIn("tim@example.com", code === "000000" ? "111111" : "000000");
    expect([wrong.status, ((await wrong.json()) as { code: string }).code]).toEqual([400, "INVALID_OTP"]);
    const res = await signIn("tim@example.com", code);
    expect(res.status).toBe(200);
    expect((await send(res.headers.get("set-cookie")!.split(";")[0]!, "GET", "/api/me")).status).toBe(200);
    expect((await signIn("tim@example.com", code)).status).toBe(400);
  });

  it("sends nothing to strangers, and answers the same", async () => {
    expect(await ctx.getCode("stranger@example.com")).toBeNull();
    const ask = (email: string) => send("", "POST", "/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
    const [known, unknown] = [await ask("bo@example.com"), await ask("stranger@example.com")];
    expect([known.status, await known.text()]).toEqual([unknown.status, await unknown.text()]);
  });

  it("still sends to an existing account whose invite is gone", async () => {
    await ctx.db.update(schema.user).set({ email: "gone@example.com" }).where(eq(schema.user.id, users.bo.id));
    expect(await ctx.getCode("gone@example.com")).toBeTruthy();
  });

  it("sends an address only a few codes at a time", async () => {
    // One of the five went to the sign-in link in the setup.
    for (let i = 0; i < 4; i++) expect(await ctx.getCode("bo@example.com")).toBeTruthy();
    expect(await ctx.getCode("bo@example.com")).toBeNull();
  });
});

describe("delete account", () => {
  it("needs a right code", async () => {
    await ctx.getCode("tim@example.com");
    for (const body of [undefined, {}, { code: "abc" }]) expect((await send(users.tim.cookie, "DELETE", "/api/me", body)).status).toBe(400);
    const wrong = await send(users.tim.cookie, "DELETE", "/api/me", { code: "000000" });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toBe("That code isn't right. Try again.");
    // A code for someone else doesn't work either.
    const annas = (await ctx.getCode("anna@example.com"))!;
    expect((await send(users.tim.cookie, "DELETE", "/api/me", { code: annas })).status).toBe(400);
    expect(await ctx.db.select().from(schema.user)).toHaveLength(3);
  });

  it("leaves nothing of the user behind", async () => {
    await push(users.tim.cookie, {
      routines: [routine(ROUTINE)],
      routineExercises: [inRoutine(uuid(20), ROUTINE, UNUSED_EX)],
      workouts: [workout(TIM_WORKOUT, { routineId: ROUTINE })],
      workoutExercises: [logged(uuid(21), TIM_WORKOUT, UNUSED_EX)],
    });
    // A change of email left halfway.
    await send(users.tim.cookie, "POST", "/api/me/email", { newEmail: "tim.new@example.com" });
    await send(users.tim.cookie, "POST", "/api/me/email/old", { newEmail: "tim.new@example.com", code: ctx.codes.at(-1)!.code });
    expect((await deleteTim()).status).toBe(200);

    for (const [name, table] of Object.entries(schema)) {
      if (!is(table, PgTable)) continue;
      const rows = JSON.stringify(await ctx.db.select().from(table as PgTable));
      expect(rows, name).not.toContain(users.tim.id);
      expect(rows, name).not.toContain("tim@example.com");
      expect(rows, name).not.toContain("tim.new@example.com");
    }
    expect(await ctx.db.select().from(schema.exercises).where(eq(schema.exercises.id, UNUSED_EX))).toHaveLength(0);
    expect((await send(users.tim.cookie, "GET", "/api/me")).status).toBe(401);
    expect(friendsResponseSchema.parse(await (await send(users.anna.cookie, "GET", "/api/friends")).json()).friends).toHaveLength(0);
  });

  it("keeps friends' workouts together, with 'Former friend' for the name", async () => {
    const bo = { userId: users.bo.id, name: "Bo" };
    await push(users.anna.cookie, {
      workouts: [
        workout(ANNA_WORKOUT, { partnerUserId: users.tim.id, partnerName: "Tim" }),
        workout(SECOND, { partnerUserId: users.bo.id, partnerName: "Bo", morePartners: [{ userId: users.tim.id, name: "Tim" }, bo] }),
      ],
      workoutExercises: [logged(uuid(30), ANNA_WORKOUT, LOGGED_EX)],
    });
    const { cursor } = await pull(users.anna.cookie);
    await deleteTim();

    const after = await pull(users.anna.cookie, cursor);
    const byId = (id: string) => after.changes.workouts.find((w) => w.id === id)!;
    expect(byId(ANNA_WORKOUT)).toMatchObject({ partnerName: FORMER_FRIEND, updatedAt: AT });
    expect(byId(SECOND)).toMatchObject({ partnerName: "Bo", morePartners: [{ name: FORMER_FRIEND }, bo] });
    // Tim's exercise in Anna's history keeps its name, but is in nobody's library.
    expect(after.sharedExercises?.find((e) => e.id === LOGGED_EX)).toMatchObject({ name: "Tim's 1", ownerId: null, isCustom: true });
    expect(after.sharedExercises?.find((e) => e.id === LOGGED_EX)?.deletedAt).not.toBeNull();
    const library = exerciseListResponseSchema.parse(await (await send(users.bo.cookie, "GET", "/api/exercises?since=2020-01-01T00:00:00.000Z")).json());
    expect(library.exercises.map((e) => e.id)).toEqual([SQUAT_ID]);
    expect(await getExercise(ctx.db, users.bo.id, LOGGED_EX).catch(() => null)).toBeNull();
  });

  it("a friend who trained offline from a shared routine can still sync", async () => {
    await push(users.tim.cookie, { routines: [routine(ROUTINE)], routineExercises: [inRoutine(uuid(40), ROUTINE, SHARED_EX)] });
    await send(users.tim.cookie, "POST", "/api/routine-shares", { routineId: ROUTINE, friendIds: [users.anna.id] });
    const { routineInvites } = friendsResponseSchema.parse(await (await send(users.anna.cookie, "GET", "/api/friends")).json());
    await send(users.anna.cookie, "POST", `/api/routine-shares/${routineInvites![0]!.id}/accept`);
    await deleteTim();

    await push(users.anna.cookie, {
      routines: [routine(OWN_ROUTINE)],
      workouts: [workout(ANNA_WORKOUT, { routineId: ROUTINE }), workout(SECOND, { routineId: OWN_ROUTINE })],
      workoutExercises: [logged(uuid(41), ANNA_WORKOUT, SHARED_EX)],
    });
    const { changes, sharedExercises } = await pull(users.anna.cookie);
    expect(changes.workouts.find((w) => w.id === ANNA_WORKOUT)?.routineId).toBeNull();
    expect(changes.workouts.find((w) => w.id === SECOND)?.routineId).toBe(OWN_ROUTINE);
    expect(changes.workoutExercises).toHaveLength(1);
    expect(sharedExercises?.map((e) => e.name)).toEqual(["Tim's 0"]);
  });
});
