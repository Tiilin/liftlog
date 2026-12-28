import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { schema } from "@liftlog/db";
import { invitesResponseSchema, signedInDevicesResponseSchema } from "@liftlog/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { ORIGIN, setup } from "./helpers";

const [OLD, NEW] = ["tim@example.com", "tim.new@example.com"];
let ctx: Awaited<ReturnType<typeof setup>>;
let tim: string;

const send = (cookie: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  ctx.app.request(path, { method, headers: { cookie, "content-type": "application/json", origin: ORIGIN, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const post = async (path: string, body: unknown, cookie = tim) => {
  const res = await send(cookie, "POST", `/api/me/email${path}`, body);
  return { status: res.status, error: ((await res.json()) as { error?: string }).error };
};
const lastCode = (to: string) => ctx.codes.filter((c) => c.to === to).at(-1)?.code;
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
const emailOf = async (cookie: string) => ((await (await send(cookie, "GET", "/api/me")).json()) as { email: string }).email;
const userId = async (email: string) => (await ctx.db.select().from(schema.user).where(eq(schema.user.email, email)))[0]!.id;
const devices = async (cookie: string) => signedInDevicesResponseSchema.parse(await (await send(cookie, "GET", "/api/me/devices")).json()).devices;

beforeEach(async () => {
  ctx = await setup("tim@example.com, anna@example.com");
  tim = (await ctx.signIn(OLD))!;
}, 30_000);

describe("changing the email", () => {
  it("takes a code from the old address and one from the new", async () => {
    const before = await devices(tim);
    expect((await post("", { newEmail: " Tim.New@Example.com " })).status).toBe(200);
    expect(lastCode(NEW)).toBeUndefined();
    expect(await post("/old", { newEmail: NEW, code: wrong(lastCode(OLD)!) })).toEqual({ status: 400, error: "That code isn't right. Try again." });
    expect((await post("/old", { newEmail: NEW, code: lastCode(OLD) })).status).toBe(200);
    expect(await emailOf(tim)).toBe(OLD);

    expect((await post("/new", { newEmail: NEW, code: wrong(lastCode(NEW)!) })).status).toBe(400);
    expect((await post("/new", { newEmail: NEW, code: lastCode(NEW) })).status).toBe(200);
    expect(await emailOf(tim)).toBe(NEW);
    expect(ctx.changesSent).toEqual([{ to: OLD, newEmail: NEW }]);
    // Confirming with a code leaves no extra session behind.
    expect(await devices(tim)).toHaveLength(before.length);
    // The new address needs no invite, and it is the same account.
    const id = await userId(NEW);
    const again = (await ctx.signIn(NEW))!;
    expect(((await (await send(again, "GET", "/api/me")).json()) as { id: string }).id).toBe(id);
  });

  it("can't skip the old address", async () => {
    expect((await post("/new", { newEmail: NEW, code: "123456" })).status).toBe(409);
    expect((await post("/resend", { newEmail: NEW })).status).toBe(409);
    for (const [path, body] of [["request-email-change", { newEmail: NEW }], ["change-email", { newEmail: NEW, otp: "123456" }]] as const) {
      expect((await send(tim, "POST", `/api/auth/email-otp/${path}`, body)).status).toBe(404);
    }
    // The proof is for one address only.
    await post("", { newEmail: NEW });
    await post("/old", { newEmail: NEW, code: lastCode(OLD) });
    expect((await post("/resend", { newEmail: "other@example.com" })).status).toBe(409);
    expect(ctx.codes.some((c) => c.to === "other@example.com")).toBe(false);
    expect((await post("/resend", { newEmail: NEW })).status).toBe(200);
    expect(ctx.codes.filter((c) => c.to === NEW)).toHaveLength(2);
  });

  it("sends nothing to an address that has an account, and doesn't say so", async () => {
    await ctx.signIn("anna@example.com");
    const sent = ctx.codes.filter((c) => c.to === "anna@example.com").length;
    await post("", { newEmail: "anna@example.com" });
    expect(await post("/old", { newEmail: "anna@example.com", code: lastCode(OLD) })).toEqual({ status: 200, error: undefined });
    expect(ctx.codes.filter((c) => c.to === "anna@example.com")).toHaveLength(sent);
  });

  it("refuses nonsense, the address you have and signed-out visitors", async () => {
    expect((await post("", { newEmail: "tim" })).status).toBe(400);
    expect(await post("", { newEmail: "TIM@example.com" })).toEqual({ status: 400, error: "That's the address you have now." });
    expect((await post("", { newEmail: NEW }, "")).status).toBe(401);
  });

  it("limits how many mails one user can send this way", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 16; i++) statuses.push((await post("", { newEmail: `n${i}@example.com` })).status);
    expect(statuses.slice(0, 15).every((s) => s === 200)).toBe(true);
    expect(statuses[15]).toBe(429);
  });

  it("closes the invite the account came from", async () => {
    await send(tim, "POST", "/api/invites", { email: "bo@example.com" });
    const bo = (await ctx.signIn("bo@example.com"))!;
    await post("", { newEmail: "bo.new@example.com" }, bo);
    await post("/old", { newEmail: "bo.new@example.com", code: lastCode("bo@example.com") }, bo);
    expect((await post("/new", { newEmail: "bo.new@example.com", code: lastCode("bo.new@example.com") }, bo)).status).toBe(200);
    expect(invitesResponseSchema.parse(await (await send(tim, "GET", "/api/invites")).json()).invites).toEqual([]);
    expect(await ctx.getCode("bo@example.com")).toBeNull();
    expect(await ctx.getCode("bo.new@example.com")).toBeTruthy();
  });

  describe("with a passkey", () => {
    /** A passkey made here, and what a phone answers when asked for it. */
    async function passkeyFor(owner: string) {
      const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const { x, y } = publicKey.export({ format: "jwk" });
      // COSE: {1: 2, 3: -7, -1: 1, -2: x, -3: y}
      const cose = Buffer.concat([Buffer.from("a5010203262001215820", "hex"), Buffer.from(x!, "base64url"), Buffer.from("225820", "hex"), Buffer.from(y!, "base64url")]);
      const id = randomBytes(16).toString("base64url");
      await ctx.db.insert(schema.passkey).values({ id, name: "iPhone", publicKey: cose.toString("base64"), userId: owner, credentialID: id, counter: 0, deviceType: "multiDevice", backedUp: true });
      return async () => {
        const asked = await send(tim, "GET", "/api/auth/passkey/generate-authenticate-options");
        const { challenge } = (await asked.json()) as { challenge: string };
        const client = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin: ORIGIN, crossOrigin: false }));
        const data = Buffer.concat([createHash("sha256").update("localhost").digest(), Buffer.from("0500000000", "hex")]);
        const signature = createSign("sha256").update(Buffer.concat([data, createHash("sha256").update(client).digest()])).sign(privateKey);
        const response = { id, rawId: id, type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: client.toString("base64url"), authenticatorData: data.toString("base64url"), signature: signature.toString("base64url") } };
        const cookie = `${tim}; ${asked.headers.get("set-cookie")!.split(";")[0]}`;
        return (newEmail: string) => post("/passkey", { newEmail, response }, cookie);
      };
    }

    it("stands in for the old address, and keeps this session", async () => {
      const answer = await (await passkeyFor(await userId(OLD)))();
      expect((await answer(NEW)).status).toBe(200);
      expect(await devices(tim)).toHaveLength(1);
      expect((await post("/new", { newEmail: NEW, code: lastCode(NEW) })).status).toBe(200);
      expect(await emailOf(tim)).toBe(NEW);
      // An answer works once.
      expect((await answer("again@example.com")).status).toBe(400);
    });

    it("must be the user's own", async () => {
      const anna = (await ctx.signIn("anna@example.com"))!;
      const answer = await (await passkeyFor(await userId("anna@example.com")))();
      expect((await answer(NEW)).status).toBe(403);
      expect(lastCode(NEW)).toBeUndefined();
      expect(await devices(anna)).toHaveLength(1);
    });
  });
});

describe("signed-in devices", () => {
  it("lists this device first and signs out the others", async () => {
    const [laptop, lost] = [(await ctx.signIn(OLD))!, (await ctx.signIn(OLD))!];
    const anna = (await ctx.signIn("anna@example.com"))!;
    const list = await devices(tim);
    expect(list.map((d) => d.current)).toEqual([true, false, false]);

    const lostId = (await devices(lost))[0]!.id;
    expect((await send(tim, "DELETE", `/api/me/devices/${lostId}`)).status).toBe(200);
    expect((await send(lost, "GET", "/api/me")).status).toBe(401);
    expect((await send(laptop, "GET", "/api/me")).status).toBe(200);

    // Not someone else's, and not this one.
    for (const id of [(await devices(anna))[0]!.id, list[0]!.id]) await send(tim, "DELETE", `/api/me/devices/${id}`);
    await send(tim, "DELETE", "/api/me/devices");
    expect((await send(laptop, "GET", "/api/me")).status).toBe(401);
    expect(await devices(tim)).toHaveLength(1);
    expect(await devices(anna)).toHaveLength(1);
  });

  it("shows a device once after signing in again on it", async () => {
    const code = await ctx.getCode(OLD);
    const res = await send(tim, "POST", "/api/auth/sign-in/email-otp", { email: OLD, otp: code }, { "user-agent": "Phone" });
    const next = res.headers.getSetCookie()[0]!.split(";")[0]!;
    expect(await devices(next)).toMatchObject([{ userAgent: "Phone", current: true }]);
    expect((await send(tim, "GET", "/api/me")).status).toBe(401);
  });
});
