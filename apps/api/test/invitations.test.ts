import { schema } from "@liftlog/db";
import { invitationSchema, meResponseSchema } from "@liftlog/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { ORIGIN, setup } from "./helpers";

const ANNA = "anna@example.com";
const DAY = 24 * 3600_000;
let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;

const post = (path: string, body: unknown, cookie = "", headers: Record<string, string> = {}) =>
  ctx.app.request(path, { method: "POST", headers: { cookie, "content-type": "application/json", origin: ORIGIN, ...headers }, body: JSON.stringify(body) });
const invite = async (email = ANNA) => {
  const res = await post("/api/invites", { email }, tim);
  return { res, ...ctx.invitations.at(-1)! };
};
const open = async (token: string) => invitationSchema.nullable().parse(await (await ctx.app.request(`/api/auth/invitation?token=${token}`)).json());
const join = async (key: string) => {
  const res = await post("/api/auth/invitation/join", { key });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null };
};
const me = async (cookie: string) => meResponseSchema.parse(await (await ctx.app.request("/api/me", { headers: { cookie } })).json());
const joinedAgo = (ms: number) => ctx.db.update(schema.user).set({ createdAt: new Date(Date.now() - ms) }).where(eq(schema.user.email, ANNA));
const invitedAgo = (ms: number) => ctx.db.update(schema.invites).set({ createdAt: new Date(Date.now() - ms) }).where(eq(schema.invites.email, ANNA));

beforeEach(async () => {
  ctx = await setup("tim@example.com");
  tim = (await ctx.signIn("tim@example.com"))!;
}, 30_000);

describe("invitations", () => {
  it("the link says who invited whom, creates the account and works once", async () => {
    const { token } = await invite(" Anna@Example.com ");
    expect(await open(token)).toEqual({ email: ANNA, inviterName: "tim" });
    const { status, cookie } = await join(token);
    expect(status).toBe(200);
    expect((await me(cookie!)).email).toBe(ANNA);
    expect(ctx.codes.some((c) => c.to === ANNA)).toBe(false);
    // Straight after joining, a passkey needs no code.
    expect((await ctx.app.request("/api/auth/passkey/generate-register-options", { headers: { cookie: cookie! } })).status).toBe(200);
    expect(await open(token)).toBeNull();
    expect((await join(token)).status).toBe(400);
  });

  it("the code alone says who it is, however it is typed, and signs in for a day more", async () => {
    const { code } = await invite();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const first = await me((await join(code.toLowerCase().replace("-", " "))).cookie!);
    expect(first.email).toBe(ANNA);
    expect((await me((await join(code)).cookie!)).id).toBe(first.id);
  });

  it("the code stops a day after joining", async () => {
    const { res } = await invite();
    expect(res.status).toBe(201);
    await invitedAgo(3 * DAY);
    const [row] = await ctx.db.select().from(schema.invites).where(eq(schema.invites.email, ANNA));
    const { inviteKeys } = await import("../src/invitations");
    const { code } = inviteKeys(String(ctx.auth.options.secret), row!);
    expect((await join(code)).status).toBe(200);
    await joinedAgo(DAY - 60_000);
    expect((await join(code)).status).toBe(200);
    await joinedAgo(DAY + 60_000);
    expect((await join(code)).status).toBe(400);
  });

  it("wrong, removed and replaced ones let nobody in", async () => {
    const old = await invite();
    const { invite: saved } = (await old.res.json()) as { invite: { id: string } };
    expect((await join("AAAA-AAAA")).status).toBe(400);
    expect((await join("x".repeat(43))).status).toBe(400);
    await ctx.app.request(`/api/invites/${saved.id}`, { method: "DELETE", headers: { cookie: tim } });
    for (const key of [old.token, old.code]) expect((await join(key)).status).toBe(400);
    expect(await open(old.token)).toBeNull();
    await invitedAgo(2 * DAY);
    const again = await invite();
    expect(again.res.status).toBe(201);
    expect((await join(old.code)).status).toBe(400);
    expect((await join(again.code)).status).toBe(200);
  });

  it("never opens an account from before the invite", async () => {
    ctx = await setup(`tim@example.com, ${ANNA}`);
    tim = (await ctx.signIn("tim@example.com"))!;
    await ctx.signIn(ANNA);
    const { token, code } = await invite();
    for (const key of [token, code]) expect((await join(key)).status).toBe(400);
  });

  it("doesn't show the inviter the link or the code", async () => {
    const { res, token, code } = await invite();
    const seen = (await res.text()) + (await (await ctx.app.request("/api/invites", { headers: { cookie: tim } })).text());
    expect(seen).toContain(ANNA);
    expect(seen).not.toContain(token);
    expect(seen).not.toContain(code);
  });

  it("limits guesses per client", async () => {
    (await ctx.auth.$context).rateLimit.enabled = true;
    const guess = async (ip: string) => (await post("/api/auth/invitation/join", { key: "AAAA-AAAA" }, "", { "cf-connecting-ip": ip })).status;
    for (let i = 0; i < 10; i++) expect(await guess("192.0.2.9")).toBe(400);
    expect(await guess("192.0.2.9")).toBe(429);
    expect(await guess("192.0.2.10")).toBe(400);
  });

  it("a passkey still needs a fresh sign-in", async () => {
    await ctx.db.update(schema.session).set({ createdAt: new Date(Date.now() - 2 * DAY) });
    expect((await ctx.app.request("/api/auth/passkey/generate-register-options", { headers: { cookie: tim } })).status).toBe(403);
    expect((await ctx.app.request("/api/auth/passkey/generate-register-options")).status).toBe(401);
  });
});
