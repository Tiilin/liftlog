import { schema } from "@liftlog/db";
import { confirmEmailChangeRequestSchema, confirmPasskeyRequestSchema, signedInDevicesResponseSchema, startEmailChangeRequestSchema } from "@liftlog/shared";
import { APIError } from "better-auth/api";
import { and, desc, eq, gt, ne, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { codeError } from "./account";
import type { AnyDb, Auth } from "./auth";
import { createLimiter } from "./limit";
import { CODE_MINUTES, type Mailer } from "./mailer";

const { invites, session, verification } = schema;
type Vars = { Variables: { userId: string; email: string; name: string; sessionId: string } };

const MINUTES = 60_000;
/** The row saying that the owner has confirmed a change to the address in `value`. */
const confirmedKey = (userId: string) => `email-change-confirmed-${userId}`;

/**
 * Changing the email address and signing out other devices (issue #187), under /api/me.
 *
 * The address is how you get back in, so a change takes proof of the account (a code to the old
 * address, or a passkey for someone who lost that inbox) and then of the new address. Better Auth's
 * own endpoints for this are off (`disabledPaths` in auth.ts): they would skip the first half.
 */
export function createAccountSecurityRoutes(db: AnyDb, auth: Auth, mailer: Mailer) {
  const app = new Hono<Vars>();
  // Every mail counts against the shared daily quota, and here the user picks who gets it.
  const mayMail = createLimiter(15, 24 * 60 * MINUTES);
  const mayTry = createLimiter(30, CODE_MINUTES * MINUTES);

  const read = async (c: Context<Vars>) => (await c.req.json().catch(() => null)) as unknown;
  const invalid = (c: Context<Vars>) => c.json({ error: "Enter a valid email address" }, 400);
  const tooMany = (c: Context<Vars>) => c.json({ error: "Too many tries. Wait a while and try again." }, 429);

  /** Remembers the proof for as long as a code works, and sends a code to the new address. */
  async function confirmed(c: Context<Vars>, newEmail: string) {
    const userId = c.get("userId");
    const identifier = confirmedKey(userId);
    await db.delete(verification).where(eq(verification.identifier, identifier));
    await db.insert(verification).values({ id: crypto.randomUUID(), identifier, value: newEmail, expiresAt: new Date(Date.now() + CODE_MINUTES * MINUTES) });
    return sendToNew(c, newEmail);
  }
  async function sendToNew(c: Context<Vars>, newEmail: string) {
    // Says nothing about an address that already has an account, and sends nothing to it.
    await auth.api.requestEmailChangeEmailOTP({ headers: c.req.raw.headers, body: { newEmail } });
    return c.json({ ok: true });
  }
  async function isConfirmed(userId: string, newEmail: string): Promise<boolean> {
    const [row] = await db
      .select({ value: verification.value })
      .from(verification)
      .where(and(eq(verification.identifier, confirmedKey(userId)), gt(verification.expiresAt, new Date())));
    return row?.value === newEmail;
  }
  const startOver = (c: Context<Vars>) => c.json({ error: "This took too long. Start over." }, 409);

  app.post("/email", async (c) => {
    const body = startEmailChangeRequestSchema.safeParse(await read(c));
    if (!body.success) return invalid(c);
    if (body.data.newEmail === c.get("email").toLowerCase()) return c.json({ error: "That's the address you have now." }, 400);
    if (!mayMail(c.get("userId"))) return tooMany(c);
    await auth.api.sendVerificationOTP({ body: { email: c.get("email"), type: "sign-in" } });
    return c.json({ ok: true });
  });

  app.post("/email/old", async (c) => {
    const body = confirmEmailChangeRequestSchema.safeParse(await read(c));
    if (!body.success) return c.json({ error: codeError(null) }, 400);
    if (!mayTry(c.get("userId")) || !mayMail(c.get("userId"))) return tooMany(c);
    try {
      // Uses the code up and counts wrong tries. The session it starts isn't needed.
      const { token } = await auth.api.signInEmailOTP({ body: { email: c.get("email"), otp: body.data.code } });
      await db.delete(session).where(eq(session.token, token));
    } catch (e) {
      if (!(e instanceof APIError)) throw e;
      return c.json({ error: codeError(e) }, 400);
    }
    return confirmed(c, body.data.newEmail);
  });

  app.post("/email/passkey", async (c) => {
    const body = confirmPasskeyRequestSchema.safeParse(await read(c));
    if (!body.success) return invalid(c);
    if (!mayTry(c.get("userId")) || !mayMail(c.get("userId"))) return tooMany(c);
    let owner: string;
    try {
      const res = await auth.api.verifyPasskeyAuthentication({ headers: c.req.raw.headers, body: { response: body.data.response as never } });
      owner = res.user.id;
      await db.delete(session).where(eq(session.token, res.session.token));
    } catch (e) {
      if (!(e instanceof APIError)) throw e;
      return c.json({ error: "That didn't work. Try again, or use the code." }, 400);
    }
    // The phone may hold passkeys for more than one account.
    if (owner !== c.get("userId")) return c.json({ error: "That passkey belongs to another account." }, 403);
    return confirmed(c, body.data.newEmail);
  });

  app.post("/email/resend", async (c) => {
    const body = startEmailChangeRequestSchema.safeParse(await read(c));
    if (!body.success) return invalid(c);
    if (!(await isConfirmed(c.get("userId"), body.data.newEmail))) return startOver(c);
    if (!mayMail(c.get("userId"))) return tooMany(c);
    return sendToNew(c, body.data.newEmail);
  });

  app.post("/email/new", async (c) => {
    const body = confirmEmailChangeRequestSchema.safeParse(await read(c));
    if (!body.success) return c.json({ error: codeError(null) }, 400);
    const [userId, old, { newEmail, code }] = [c.get("userId"), c.get("email"), body.data];
    if (!mayTry(userId)) return tooMany(c);
    if (!(await isConfirmed(userId, newEmail))) return startOver(c);
    try {
      await auth.api.changeEmailEmailOTP({ headers: c.req.raw.headers, body: { newEmail, otp: code } });
    } catch (e) {
      if (!(e instanceof APIError)) throw e;
      return c.json({ error: codeError(e) }, 400);
    }
    await db.delete(verification).where(eq(verification.identifier, confirmedKey(userId)));
    // The invite did its job. Left open it would look unanswered to whoever sent it, and let the old address in again.
    await db.update(invites).set({ revokedAt: new Date() }).where(eq(invites.email, old.toLowerCase()));
    await mailer.sendEmailChanged(old, newEmail).catch((e: unknown) => console.error("Email about a changed address failed", e));
    return c.json({ ok: true });
  });

  app.get("/devices", async (c) => {
    const rows = await db
      .select({ id: session.id, userAgent: session.userAgent, createdAt: session.createdAt, updatedAt: session.updatedAt })
      .from(session)
      .where(and(eq(session.userId, c.get("userId")), gt(session.expiresAt, new Date())))
      .orderBy(desc(sql`${session.id} = ${c.get("sessionId")}`), desc(session.updatedAt));
    return c.json(
      signedInDevicesResponseSchema.parse({
        devices: rows.map((r) => ({ id: r.id, userAgent: r.userAgent || null, signedInAt: r.createdAt.toISOString(), lastActiveAt: r.updatedAt.toISOString(), current: r.id === c.get("sessionId") })),
      }),
    );
  });

  /** Every other device, or one of them. This one signs out with *Sign out*. */
  const others = (c: Context<Vars>) => and(eq(session.userId, c.get("userId")), ne(session.id, c.get("sessionId")));
  app.delete("/devices", async (c) => {
    await db.delete(session).where(others(c));
    return c.json({ ok: true });
  });
  app.delete("/devices/:id", async (c) => {
    await db.delete(session).where(and(others(c), eq(session.id, c.req.param("id"))));
    return c.json({ ok: true });
  });

  return app;
}
