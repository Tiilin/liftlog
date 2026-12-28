import { schema } from "@liftlog/db";
import { expect, it } from "vitest";
import { ORIGIN, setup } from "./helpers";

async function limitedApp() {
  const ctx = await setup();
  // Better Auth only limits in production.
  (await ctx.auth.$context).rateLimit.enabled = true;
  const post = (path: string, body: object, headers: Record<string, string>) =>
    ctx.app.request(`/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
      body: JSON.stringify(body),
    });
  const askForCode = async (headers: Record<string, string>) =>
    (await post("/email-otp/send-verification-otp", { email: "stranger@example.com", type: "sign-in" }, headers)).status;
  return { ...ctx, post, askForCode };
}

it("limits each client on its own", async () => {
  const { askForCode } = await limitedApp();
  const one = { "cf-connecting-ip": "192.0.2.1" };
  for (let i = 0; i < 3; i++) expect(await askForCode(one)).toBe(200);
  expect(await askForCode(one)).toBe(429);
  expect(await askForCode({ "cf-connecting-ip": "192.0.2.2" })).toBe(200);
});

it("ignores addresses the client can make up", async () => {
  const { askForCode } = await limitedApp();
  const forged = (n: number) => ({
    "cf-connecting-ip": "192.0.2.3",
    "x-forwarded-for": `198.51.100.${n}`,
    "x-real-ip": `198.51.100.${n}`,
    "true-client-ip": `198.51.100.${n}`,
  });
  for (let i = 0; i < 3; i++) expect(await askForCode(forged(i))).toBe(200);
  expect(await askForCode(forged(4))).toBe(429);
});

it("doesn't store the address with the session", async () => {
  const { db, post, getCode } = await limitedApp();
  const otp = await getCode("tim@example.com");
  const res = await post("/sign-in/email-otp", { email: "tim@example.com", otp }, { "cf-connecting-ip": "192.0.2.4" });
  expect(res.status).toBe(200);
  expect(await db.select({ ip: schema.session.ipAddress }).from(schema.session)).toEqual([{ ip: "" }]);
});
