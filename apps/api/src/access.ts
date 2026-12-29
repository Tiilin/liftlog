import { schema } from "@liftlog/db";
import { isEmailAllowed, parseAllowlist } from "@liftlog/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { AnyDb } from "./auth";

/**
 * Who may use Crosscut. Admins come from ADMIN_EMAILS, fixed invites from
 * ALLOWED_EMAILS, and admins invite friends at runtime (invites table).
 */
export interface Access {
  isAdmin(email: string): boolean;
  mayJoin(email: string): Promise<boolean>;
  /** Invited, or already has an account: removing an invite never locks anyone out. */
  maySignIn(email: string): Promise<boolean>;
}

export function createAccess(db: AnyDb, opts: { allowedEmails?: string; adminEmails?: string }): Access {
  const admins = parseAllowlist(opts.adminEmails);
  const fixed = parseAllowlist(opts.allowedEmails);
  const access: Access = {
    isAdmin: (email) => isEmailAllowed(admins, email),
    async mayJoin(email) {
      if (isEmailAllowed(admins, email) || isEmailAllowed(fixed, email)) return true;
      const [row] = await db
        .select({ id: schema.invites.id })
        .from(schema.invites)
        .where(and(eq(schema.invites.email, email.trim().toLowerCase()), isNull(schema.invites.revokedAt)))
        .limit(1);
      return !!row;
    },
    async maySignIn(email) {
      const [row] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(sql`lower(${schema.user.email})`, email.trim().toLowerCase())).limit(1);
      return !!row || access.mayJoin(email);
    },
  };
  return access;
}
