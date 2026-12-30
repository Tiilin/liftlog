import { upsertLibraryExercises } from "@liftlog/db";
import { createAccess } from "../src/access";
import { createApp, type AppOptions } from "../src/app";
import { createAuth } from "../src/auth";
import type { Mailer } from "../src/mailer";
import { migratedDb } from "./db";

export const ORIGIN = "http://localhost:5173";
export const SQUAT_ID = "11111111-1111-5111-8111-111111111111";

export async function setup(allowedEmails = "tim@example.com, Friend@Example.com", adminEmails = "", extra: (db: Awaited<ReturnType<typeof migratedDb>>) => Partial<AppOptions> = () => ({})) {
  const codes: { to: string; code: string }[] = [];
  const invitesSent: string[] = [];
  const invitations: { to: string; token: string; code: string }[] = [];
  const changesSent: { to: string; newEmail: string }[] = [];
  const mailer: Mailer = {
    async sendCode(to, code) { codes.push({ to, code }); },
    async sendEmailChanged(to, newEmail) { changesSent.push({ to, newEmail }); },
    async sendInvite(to, _inviter, { joinUrl, code }) { invitesSent.push(to); invitations.push({ to, token: joinUrl.split("/join/")[1]!, code }); return true; },
  };
  const db = await migratedDb();
  await upsertLibraryExercises(db, [
    { id: SQUAT_ID, slug: "Barbell_Squat", name: "Barbell Squat", category: "strength", equipment: "barbell", primaryMuscles: ["quadriceps"], imagePaths: ["Barbell_Squat/0.jpg"] },
  ]);
  const auth = createAuth(db, { secret: "test-secret-test-secret-test-secret-123", baseURL: ORIGIN, webOrigin: ORIGIN, rpID: "localhost", allowedEmails, adminEmails }, mailer);
  const access = createAccess(db, { allowedEmails, adminEmails });
  const app = createApp(db, auth, { access, mailer, appUrl: ORIGIN, ...extra(db) });

  async function signIn(email: string): Promise<string | null> {
    const code = await getCode(email);
    if (!code) return null;
    const res = await app.request("/api/auth/sign-in/email-otp", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, otp: code }),
    });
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
  return { app, db, auth, access, signIn, getCode, codes, invitesSent, invitations, changesSent };
}
