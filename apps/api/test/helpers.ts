import { upsertLibraryExercises } from "@liftlog/db";
import { createAccess } from "../src/access";
import { createApp, type AppOptions } from "../src/app";
import { createAuth } from "../src/auth";
import type { Mailer } from "../src/mailer";
import { migratedDb } from "./db";

export const ORIGIN = "http://localhost:5173";
export const SQUAT_ID = "11111111-1111-5111-8111-111111111111";

export async function setup(allowedEmails = "tim@example.com, Friend@Example.com", adminEmails = "", extra: (db: Awaited<ReturnType<typeof migratedDb>>) => Partial<AppOptions> = () => ({})) {
  const sent: { to: string; url: string }[] = [];
  const codes: { to: string; code: string }[] = [];
  const invitesSent: string[] = [];
  const mailer: Mailer = {
    async sendCode(to, code) { codes.push({ to, code }); },
    async sendMagicLink(to, url) { sent.push({ to, url }); },
    async sendInvite(to) { invitesSent.push(to); return true; },
  };
  const db = await migratedDb();
  await upsertLibraryExercises(db, [
    { id: SQUAT_ID, slug: "Barbell_Squat", name: "Barbell Squat", category: "strength", equipment: "barbell", primaryMuscles: ["quadriceps"], imagePaths: ["Barbell_Squat/0.jpg"] },
  ]);
  const auth = createAuth(db, { secret: "test-secret-test-secret-test-secret-123", baseURL: ORIGIN, webOrigin: ORIGIN, rpID: "localhost", allowedEmails, adminEmails }, mailer);
  const access = createAccess(db, { allowedEmails, adminEmails });
  const app = createApp(db, auth, { access, mailer, appUrl: ORIGIN, ...extra(db) });

  async function signIn(email: string): Promise<string | null> {
    const before = sent.length;
    await app.request("/api/auth/sign-in/magic-link", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, callbackURL: "/" }),
    });
    const mail = sent[before];
    if (!mail) return null;
    const verify = new URL(mail.url);
    const res = await app.request(verify.pathname + verify.search, { headers: { origin: ORIGIN } });
    const cookie = res.headers.get("set-cookie");
    return cookie ? cookie.split(";")[0]! : null;
  }
  /** Asks for a code by email. Null when none was sent. */
  async function getCode(email: string): Promise<string | null> {
    const before = codes.length;
    await app.request("/api/auth/email-otp/send-verification-otp", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, type: "sign-in" }),
    });
    return codes[before]?.code ?? null;
  }
  return { app, db, auth, access, signIn, getCode, invitesSent };
}
