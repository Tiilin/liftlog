import { serve } from "@hono/node-server";
import { createDb, fetchLibraryRows, libraryExerciseCount, runMigrations, upsertLibraryExercises } from "@liftlog/db";
import { createAccess } from "./access";
import { createApp } from "./app";
import { createAuth } from "./auth";
import { loadEnv } from "./env";
import { createMailer } from "./mailer";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);

// Render's free plan has no pre-deploy step, so migrate and seed on boot.
// Both are idempotent.
await runMigrations(db);
if ((await libraryExerciseCount(db)) === 0) {
  const n = await upsertLibraryExercises(db, await fetchLibraryRows());
  console.log(`Seeded ${n} library exercises`);
}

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

serve({ fetch: createApp(db, auth, { access, mailer, appUrl: env.WEB_ORIGIN }).fetch, port: env.PORT }, (info) => {
  console.log(`Liftlog API listening on :${info.port}`);
});
