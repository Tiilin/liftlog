import { serve } from "@hono/node-server";
import { createDb } from "@liftlog/db";
import { createAccess } from "./access";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadEnv } from "./env";
import { proxiedFetch } from "./garmin";
import { createMailer } from "./mailer";
import { createPush, createWebPushSender } from "./push";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);

// Migrations and the library seed run in CI (pnpm db:release) before Render deploys.

const mailer = createMailer(env.RESEND_API_KEY, env.MAIL_FROM);
const access = createAccess(db, { allowedEmails: env.ALLOWED_EMAILS, adminEmails: env.ADMIN_EMAILS });

const auth = createAuth(
  db,
  {
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    webOrigin: env.WEB_ORIGIN,
    rpID: env.RP_ID,
    allowedEmails: env.ALLOWED_EMAILS,
    adminEmails: env.ADMIN_EMAILS,
  },
  mailer,
);

const vapid =
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT ?? env.WEB_ORIGIN }
    : null;
const push = createPush(db, vapid && createWebPushSender(vapid), vapid?.publicKey);

const garminFetch = env.GARMIN_PROXY_URL ? proxiedFetch(env.GARMIN_PROXY_URL) : undefined;

serve({ fetch: createApp(db, auth, { access, mailer, appUrl: env.WEB_ORIGIN, push, jobSecret: env.NOTIFY_JOB_SECRET, garminFetch }).fetch, port: env.PORT }, (info) => {
  console.log(`Crosscut API listening on :${info.port}`);
});
