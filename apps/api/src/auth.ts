import { passkey } from "@better-auth/passkey";
import { isEmailAllowed, parseAllowlist } from "@liftlog/shared";
import { schema } from "@liftlog/db";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { Mailer } from "./mailer";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<PgQueryResultHKT, any>;

export interface AuthConfig {
  secret: string;
  baseURL: string;
  webOrigin: string;
  rpID: string;
  allowedEmails: string;
}

export function createAuth(db: AnyDb, config: AuthConfig, mailer: Mailer) {
  const allowlist = parseAllowlist(config.allowedEmails);

  return betterAuth({
    appName: "Liftlog",
    secret: config.secret,
    baseURL: config.baseURL,
    basePath: "/api/auth",
    trustedOrigins: [config.webOrigin],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        passkey: schema.passkey,
      },
    }),
    session: {
      // Stay signed in on the phone; refresh daily.
      expiresIn: 60 * 60 * 24 * 90,
      updateAge: 60 * 60 * 24,
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!isEmailAllowed(allowlist, user.email)) {
              throw new APIError("FORBIDDEN", { message: "This email is not invited to Liftlog" });
            }
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: 60 * 15,
        sendMagicLink: async ({ email, url }) => {
          // Silently skip non-invited emails: don't leak who is invited, don't send spam.
          if (!isEmailAllowed(allowlist, email)) return;
          await mailer.sendMagicLink(email, url);
        },
      }),
      passkey({
        rpID: config.rpID,
        rpName: "Liftlog",
        origin: config.webOrigin,
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
