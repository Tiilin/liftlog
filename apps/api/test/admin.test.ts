import { schema } from "@liftlog/db";
import { allInvitesResponseSchema, createInviteResponseSchema, invitesResponseSchema, meResponseSchema } from "@liftlog/shared";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers";

let ctx: Awaited<ReturnType<typeof setup>>;
let admin: string;
let friend: string;

beforeAll(async () => {
  // Admin is only in ADMIN_EMAILS; friend@example.com is in ALLOWED_EMAILS.
  ctx = await setup("friend@example.com", "Tim@Example.com");
  admin = (await ctx.signIn("tim@example.com"))!;
  friend = (await ctx.signIn("friend@example.com"))!;
}, 30_000);

const json = (cookie: string, body: unknown) => ({ method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("admin and invites", () => {
  it("reports admin status on /me", async () => {
    expect(meResponseSchema.parse(await (await ctx.app.request("/api/me", { headers: { cookie: admin } })).json()).isAdmin).toBe(true);
    expect(meResponseSchema.parse(await (await ctx.app.request("/api/me", { headers: { cookie: friend } })).json()).isAdmin).toBe(false);
  });

  it("only admins see everyone's invites and change the setting", async () => {
    expect((await ctx.app.request("/api/admin/invites", { headers: { cookie: friend } })).status).toBe(403);
    expect((await ctx.app.request("/api/admin/invites", json(friend, { email: "x@example.com" }))).status).toBe(403);
    expect((await ctx.app.request("/api/admin/invites/settings", { ...json(friend, { friendsCanInvite: true }), method: "PUT" })).status).toBe(403);
  });

  it("an invited email can sign up; a removed invite cannot", async () => {
    expect(await ctx.signIn("newbie@example.com")).toBeNull();

    const res = await ctx.app.request("/api/admin/invites", json(admin, { email: " NewBie@Example.com " }));
    expect(res.status).toBe(201);
    const created = createInviteResponseSchema.parse(await res.json());
    expect(created).toMatchObject({ emailed: true, invite: { email: "newbie@example.com", joinedAt: null } });
    expect(ctx.invitesSent).toContain("newbie@example.com");

    expect(await ctx.signIn("newbie@example.com")).toBeTruthy();
    const list = allInvitesResponseSchema.parse(await (await ctx.app.request("/api/admin/invites", { headers: { cookie: admin } })).json());
    expect(list.invites.find((i) => i.email === "newbie@example.com")?.joinedAt).not.toBeNull();

    const pending = createInviteResponseSchema.parse(await (await ctx.app.request("/api/admin/invites", json(admin, { email: "later@example.com" }))).json());
    await ctx.app.request(`/api/admin/invites/${pending.invite.id}`, { method: "DELETE", headers: { cookie: admin } });
    expect(await ctx.signIn("later@example.com")).toBeNull();
  });

  it("rejects invalid emails", async () => {
    expect((await ctx.app.request("/api/admin/invites", json(admin, { email: "nope" }))).status).toBe(400);
  });
});

describe("invites for everyone", () => {
  const invite = (cookie: string, email: string) => ctx.app.request("/api/invites", json(cookie, { email }));
  const mine = async (cookie: string) => invitesResponseSchema.parse(await (await ctx.app.request("/api/invites", { headers: { cookie } })).json());
  const all = async () => allInvitesResponseSchema.parse(await (await ctx.app.request("/api/admin/invites", { headers: { cookie: admin } })).json());
  const remove = (cookie: string, id: string) => ctx.app.request(`/api/invites/${id}`, { method: "DELETE", headers: { cookie } });
  const age = (email: string) => ctx.db.update(schema.invites).set({ createdAt: new Date(Date.now() - 25 * 3600_000) }).where(eq(schema.invites.email, email));
  const newUser = async (email: string) => {
    await ctx.app.request("/api/admin/invites", json(admin, { email }));
    return (await ctx.signIn(email))!;
  };

  it("lets a friend invite, and shows the admin who invited whom", async () => {
    expect((await invite(friend, "pal@example.com")).status).toBe(201);
    expect(await mine(friend)).toMatchObject({ canInvite: true, maxPending: 5, invites: [{ email: "pal@example.com", joinedAt: null }] });
    expect((await mine(admin)).maxPending).toBeNull();
    expect((await mine(admin)).invites.map((i) => i.email)).not.toContain("pal@example.com");
    expect((await all()).invites.find((i) => i.email === "pal@example.com")?.invitedBy).toBe("friend");
    expect(await ctx.signIn("pal@example.com")).toBeTruthy();
    expect((await mine(friend)).invites[0]!.joinedAt).not.toBeNull();
  });

  it("stops at five waiting invites, and the ones who joined don't count", async () => {
    const a = await newUser("five@example.com");
    for (let i = 0; i < 5; i++) expect((await invite(a, `w${i}@example.com`)).status).toBe(201);
    const refused = await invite(a, "w5@example.com");
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toBe("You already have 5 invites waiting.");
    expect(await ctx.signIn("w0@example.com")).toBeTruthy();
    expect((await invite(a, "w5@example.com")).status).toBe(201);
  });

  it("doesn't let two at once pass the limit", async () => {
    const a = await newUser("race@example.com");
    for (let i = 0; i < 4; i++) await invite(a, `r${i}@example.com`);
    const res = await Promise.all([invite(a, "r4@example.com"), invite(a, "r5@example.com")]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("limits a day's invites even when they are removed, and re-inviting the same address", async () => {
    const a = await newUser("daily@example.com");
    for (let i = 0; i < 10; i++) {
      const res = await invite(a, `d${i}@example.com`);
      expect(res.status).toBe(201);
      await remove(a, createInviteResponseSchema.parse(await res.json()).invite.id);
    }
    expect((await invite(a, "d10@example.com")).status).toBe(429);
    for (let i = 0; i < 10; i++) await age(`d${i}@example.com`);
    expect((await invite(a, "d0@example.com")).status).toBe(201);
    const again = (await mine(a)).invites.find((i) => i.email === "d0@example.com")!;
    await remove(a, again.id);
    expect((await invite(a, "d0@example.com")).status).toBe(429);
  });

  it("doesn't take over someone else's invite, remove it, or tell who already uses Liftlog", async () => {
    const [a, b] = [await newUser("one@example.com"), await newUser("two@example.com")];
    const id = createInviteResponseSchema.parse(await (await invite(a, "shared@example.com")).json()).invite.id;
    expect((await invite(b, "shared@example.com")).status).toBe(409);
    await remove(b, id);
    expect((await mine(a)).invites).toHaveLength(1);
    // friend@example.com has an account through ALLOWED_EMAILS, without an invite.
    const res = createInviteResponseSchema.parse(await (await invite(b, "friend@example.com")).json());
    expect(res.invite.joinedAt).toBeNull();
    expect((await mine(b)).invites[0]!.joinedAt).toBeNull();
    // The admin sees both, and may remove any.
    expect((await all()).invites.find((i) => i.email === "friend@example.com")?.joinedAt).not.toBeNull();
    await remove(admin, id);
    expect((await mine(a)).invites).toHaveLength(0);
  });

  it("can be turned off for everyone but admins", async () => {
    const put = (friendsCanInvite: boolean) => ctx.app.request("/api/admin/invites/settings", { ...json(admin, { friendsCanInvite }), method: "PUT" });
    expect((await put(false)).status).toBe(200);
    expect((await mine(friend)).canInvite).toBe(false);
    expect((await all()).friendsCanInvite).toBe(false);
    expect((await invite(friend, "no@example.com")).status).toBe(403);
    expect((await invite(admin, "yes@example.com")).status).toBe(201);
    await put(true);
    expect((await mine(friend)).canInvite).toBe(true);
  });
});
