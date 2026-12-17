import { createInviteResponseSchema, invitesResponseSchema, meResponseSchema } from "@liftlog/shared";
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

  it("only admins can manage invites", async () => {
    expect((await ctx.app.request("/api/admin/invites", { headers: { cookie: friend } })).status).toBe(403);
    expect((await ctx.app.request("/api/admin/invites", json(friend, { email: "x@example.com" }))).status).toBe(403);
  });

  it("an invited email can sign up; a removed invite cannot", async () => {
    expect(await ctx.signIn("newbie@example.com")).toBeNull();

    const res = await ctx.app.request("/api/admin/invites", json(admin, { email: " NewBie@Example.com " }));
    expect(res.status).toBe(201);
    const created = createInviteResponseSchema.parse(await res.json());
    expect(created).toMatchObject({ emailed: true, invite: { email: "newbie@example.com", joinedAt: null } });
    expect(ctx.invitesSent).toContain("newbie@example.com");

    expect(await ctx.signIn("newbie@example.com")).toBeTruthy();
    const list = invitesResponseSchema.parse(await (await ctx.app.request("/api/admin/invites", { headers: { cookie: admin } })).json());
    expect(list.invites.find((i) => i.email === "newbie@example.com")?.joinedAt).not.toBeNull();

    const pending = createInviteResponseSchema.parse(await (await ctx.app.request("/api/admin/invites", json(admin, { email: "later@example.com" }))).json());
    await ctx.app.request(`/api/admin/invites/${pending.invite.id}`, { method: "DELETE", headers: { cookie: admin } });
    expect(await ctx.signIn("later@example.com")).toBeNull();
  });

  it("rejects invalid emails", async () => {
    expect((await ctx.app.request("/api/admin/invites", json(admin, { email: "nope" }))).status).toBe(400);
  });
});
