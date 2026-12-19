import { avatarResponseSchema, friendsResponseSchema, meResponseSchema } from "@liftlog/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers";

let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;
let anna: string;

beforeAll(async () => {
  ctx = await setup("tim@example.com, anna@example.com");
  tim = (await ctx.signIn("tim@example.com"))!;
  anna = (await ctx.signIn("anna@example.com"))!;
}, 30_000);

/** Smallest byte strings the server recognises as WebP and JPEG (it checks the signature only). */
const webp = (fill = 1, size = 2000) => {
  const b = new Uint8Array(size).fill(fill);
  b.set([..."RIFF"].map((ch) => ch.charCodeAt(0)), 0);
  b.set([..."WEBP"].map((ch) => ch.charCodeAt(0)), 8);
  return b;
};
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const put = (cookie: string | null, body: Uint8Array, type = "image/webp") =>
  ctx.app.request("/api/me/avatar", { method: "PUT", headers: { ...(cookie ? { cookie } : {}), "content-type": type }, body });
const me = async (cookie: string) => meResponseSchema.parse(await (await ctx.app.request("/api/me", { headers: { cookie } })).json());
const meId = async (cookie: string) => (await me(cookie)).id;

describe("profile pictures", () => {
  it("needs a session", async () => {
    expect((await put(null, webp())).status).toBe(401);
    expect((await ctx.app.request("/api/me/avatar", { method: "DELETE" })).status).toBe(401);
    expect((await ctx.app.request(`/api/avatars/x/0123456789abcdef`)).status).toBe(401);
  });

  it("uploads, serves with an immutable cache header, and shows up in /me", async () => {
    expect((await me(tim)).avatarHash).toBeNull();
    const res = await put(tim, webp());
    expect(res.status).toBe(200);
    const { avatarHash } = avatarResponseSchema.parse(await res.json());
    expect(avatarHash).toMatch(/^[0-9a-f]{16}$/);
    expect((await me(tim)).avatarHash).toBe(avatarHash);

    // Any signed-in user (e.g. a friend) can load it.
    const img = await ctx.app.request(`/api/avatars/${await meId(tim)}/${avatarHash}`, { headers: { cookie: anna } });
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/webp");
    expect(img.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(webp());
  });

  it("changes the hash with the picture and stops serving the old version", async () => {
    const first = avatarResponseSchema.parse(await (await put(tim, webp(1))).json()).avatarHash!;
    const second = avatarResponseSchema.parse(await (await put(tim, jpeg(), "image/jpeg")).json()).avatarHash!;
    expect(second).not.toBe(first);
    const id = await meId(tim);
    expect((await ctx.app.request(`/api/avatars/${id}/${first}`, { headers: { cookie: tim } })).status).toBe(404);
    const img = await ctx.app.request(`/api/avatars/${id}/${second}`, { headers: { cookie: tim } });
    expect(img.headers.get("content-type")).toBe("image/jpeg");
  });

  it("checks the type from the bytes, not the header", async () => {
    expect((await put(tim, png(), "image/webp")).status).toBe(415);
    expect((await put(tim, new TextEncoder().encode("<svg onload=alert(1)>"), "image/jpeg")).status).toBe(415);
    expect((await put(tim, new Uint8Array(), "image/webp")).status).toBe(415);
  });

  it("refuses pictures over 200 kB", async () => {
    expect((await put(tim, webp(2, 200 * 1024 + 1))).status).toBe(413);
    expect((await put(tim, webp(2, 200 * 1024))).status).toBe(200);
  });

  it("is listed for friends and removed with DELETE", async () => {
    const hash = avatarResponseSchema.parse(await (await put(anna, webp(3))).json()).avatarHash;
    const json = (cookie: string, method: string, body?: unknown) => ({ method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    await ctx.app.request("/api/friends/requests", json(tim, "POST", { email: "anna@example.com" }));
    const list = friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie: anna } })).json());
    const reqId = list.incoming[0]!.id;
    expect((await ctx.app.request(`/api/friends/requests/${reqId}/accept`, json(anna, "POST"))).status).toBeLessThan(300);
    const timsView = friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie: tim } })).json());
    expect(timsView.friends[0]).toMatchObject({ name: "anna", avatarHash: hash });

    expect((await ctx.app.request("/api/me/avatar", { method: "DELETE", headers: { cookie: anna } })).status).toBe(204);
    expect((await me(anna)).avatarHash).toBeNull();
    expect((await ctx.app.request(`/api/avatars/${await meId(anna)}/${hash}`, { headers: { cookie: tim } })).status).toBe(404);
    const after = friendsResponseSchema.parse(await (await ctx.app.request("/api/friends", { headers: { cookie: tim } })).json());
    expect(after.friends[0]!.avatarHash).toBeNull();
  });
});
