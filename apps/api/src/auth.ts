import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { schema } from "@liftlog/db";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { jwt } from "better-auth/plugins/jwt";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { createAccess } from "./access";
import { invitation } from "./invitations";
import { createLimiter } from "./limit";
import { CODE_MINUTES, type Mailer } from "./mailer";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<PgQueryResultHKT, any>;

export interface AuthConfig {
  secret: string;
  baseURL: string;
  webOrigin: string;
  rpID: string;
  allowedEmails: string;
  adminEmails?: string;
}

/** The MCP endpoint, as Claude sees it (same origin as the web app). */
export const mcpResource = (baseURL: string) => `${baseURL.replace(/\/$/, "")}/api/mcp`;
export const MCP_SCOPES = ["openid", "profile", "email", "offline_access", "liftlog:read", "liftlog:write"];

export function createAuth(db: AnyDb, config: AuthConfig, mailer: Mailer) {
  const access = createAccess(db, config);
  // Every address shares the daily email quota, so one address can only use a little of it.
  const mayMail = createLimiter(5, CODE_MINUTES * 60_000);

  return betterAuth({
    appName: "Crosscut",
    secret: config.secret,
    baseURL: config.baseURL,
    basePath: "/api/auth",
    trustedOrigins: [config.webOrigin],
    // The JWT plugin signs MCP access tokens; its own /token route must be off.
    // Changing the email goes through /api/me/email, which asks for proof of the old address first.
    disabledPaths: ["/token", "/email-otp/request-email-change", "/email-otp/change-email"],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        passkey: schema.passkey,
        jwks: schema.jwks,
        oauthClient: schema.oauthClient,
        oauthResource: schema.oauthResource,
        oauthClientResource: schema.oauthClientResource,
        oauthRefreshToken: schema.oauthRefreshToken,
        oauthAccessToken: schema.oauthAccessToken,
        oauthConsent: schema.oauthConsent,
        oauthClientAssertion: schema.oauthClientAssertion,
      },
    }),
    session: {
      // Stay signed in on the phone; refresh daily.
      expiresIn: 60 * 60 * 24 * 90,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      // Rate limits count per client. Render's edge (Cloudflare) sets this header, also through the
      // static site's rewrite, and refuses requests that bring their own. X-Forwarded-For keeps what the client sent.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    hooks: {
      // Signing in again on the same device (to add a passkey, say) replaces its session, so the list
      // of devices shows it once. Calls from our own routes have no request and leave it alone.
      after: createAuthMiddleware(async (ctx) => {
        const next = ctx.context.newSession;
        if (!ctx.request || !next) return;
        const old = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
        if (old && old !== next.session.token) await ctx.context.internalAdapter.deleteSession(old);
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // The address is only for the rate limits; don't keep it with the session.
          before: async (session) => ({ data: { ...session, ipAddress: "" } }),
        },
      },
      user: {
        create: {
          before: async (user) => {
            if (!(await access.mayJoin(user.email))) {
              throw new APIError("FORBIDDEN", { message: "This email is not invited to Crosscut" });
            }
          },
        },
      },
    },
    plugins: [
      // Codes are typed into the app: on iPhone a link opens Safari, not the Home Screen app.
      emailOTP({
        changeEmail: { enabled: true },
        otpLength: 6,
        expiresIn: CODE_MINUTES * 60,
        storeOTP: "hashed",
        sendVerificationOTP: async ({ email, otp, type }) => {
          // Silently skip others: don't leak who is invited, don't send spam.
          // A new address for an existing account may be anyone's; /api/me/email has limits of its own.
          if (type === "change-email" ? !mayMail(email.toLowerCase()) : type !== "sign-in" || !(await access.maySignIn(email)) || !mayMail(email.toLowerCase())) return;
          await mailer.sendCode(email, otp);
        },
      }),
      // The link and the code in an invitation email.
      invitation(db, config.secret),
      passkey({
        rpID: config.rpID,
        rpName: "Crosscut",
        origin: config.webOrigin,
      }),
      // OAuth 2.1 authorization server for MCP clients such as Claude.
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: mcpResource(config.baseURL),
        loginPage: "/oauth/login",
        consentPage: "/oauth/consent",
        scopes: MCP_SCOPES,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
      // Clients that identify with a metadata URL (Client ID Metadata Documents).
      cimd({ fetchClientMetadataResource }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
