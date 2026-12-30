import { schema } from "@liftlog/db";
import { asInviteCode, INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH, type Invitation } from "@liftlog/shared";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { eq, isNull, sql } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AnyDb } from "./auth";
import { displayName } from "./routine-shares";

const { invites, user } = schema;

/** How long the code still signs in after the account was made: the Home Screen app doesn't share Safari's session. */
const CODE_AFTER_JOIN_MS = 24 * 3600_000;

type InviteKey = { id: string; createdAt: Date };

/**
 * The personal link and code in an invitation email. Both are worked out from the invite and the server's
 * secret, so nothing that lets anyone in is stored, and inviting again gives new ones.
 */
export function inviteKeys(secret: string, { id, createdAt }: InviteKey): { token: string; code: string } {
  const digest = (what: string) => createHmac("sha256", secret).update(`crosscut-invite-${what}:${id}:${createdAt.getTime()}`).digest();
  // 32 characters, so each byte picks one evenly.
  const chars = [...digest("code").subarray(0, 8)].map((b) => INVITE_CODE_ALPHABET[b % INVITE_CODE_ALPHABET.length]).join("");
  return { token: digest("link").toString("base64url"), code: asInviteCode(chars) };
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The invite a link's token or a typed code belongs to. Null when it is wrong, removed or has done its job. */
async function findInvite(db: AnyDb, secret: string, key: string) {
  const byCode = key.length <= INVITE_CODE_LENGTH;
  const wanted = byCode ? asInviteCode(key) : key;
  const rows = await db
    .select({ id: invites.id, email: invites.email, createdAt: invites.createdAt, invitedBy: invites.invitedBy, userId: user.id, joinedAt: user.createdAt })
    .from(invites)
    .leftJoin(user, sql`lower(${user.email}) = ${invites.email}`)
    .where(isNull(invites.revokedAt));
  const row = rows.find((r) => same(byCode ? inviteKeys(secret, r).code : inviteKeys(secret, r).token, wanted));
  if (!row) return null;
  if (!row.userId) return row;
  // The link is for the first time only. An account from before the invite never came from it.
  const justJoined = row.joinedAt! >= row.createdAt && Date.now() - row.joinedAt!.getTime() < CODE_AFTER_JOIN_MS;
  return byCode && justJoined ? row : null;
}

/** Signing in with an invitation: it was mailed to the address it is for, so it proves as much as an emailed code. */
export function invitation(db: AnyDb, secret: string) {
  return {
    id: "invitation",
    // Only wrong guesses come close to this; a code has 32^8 possibilities.
    rateLimit: [{ pathMatcher: (path: string) => path.startsWith("/invitation"), window: 60, max: 10 }],
    endpoints: {
      openInvitation: createAuthEndpoint("/invitation", { method: "GET", query: z.object({ token: z.string().min(INVITE_CODE_LENGTH + 1).max(100) }) }, async (ctx) => {
        const invite = await findInvite(db, secret, ctx.query.token);
        if (!invite) return ctx.json(null);
        const [from] = invite.invitedBy ? await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, invite.invitedBy)) : [];
        return ctx.json({ email: invite.email, inviterName: from ? displayName(from.name, from.email) : null } satisfies Invitation);
      }),
      joinWithInvitation: createAuthEndpoint("/invitation/join", { method: "POST", body: z.object({ key: z.string().min(1).max(100) }) }, async (ctx) => {
        const { key } = ctx.body;
        const invite = await findInvite(db, secret, key);
        if (!invite) {
          throw new APIError("BAD_REQUEST", { message: key.length <= INVITE_CODE_LENGTH ? "That code isn't right. Try again." : "This invitation has already been used." });
        }
        const account =
          (invite.userId ? await ctx.context.internalAdapter.findUserById(invite.userId) : null) ??
          (await ctx.context.internalAdapter.createUser({ email: invite.email, emailVerified: true, name: "" }, { method: "invitation" }));
        const session = await ctx.context.internalAdapter.createSession(account.id);
        await setSessionCookie(ctx, { session, user: account });
        return ctx.json({ ok: true });
      }),
    },
  } satisfies BetterAuthPlugin;
}
