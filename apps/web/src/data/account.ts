import { authClient } from "../auth-client";
import { deviceName } from "../device";
import { authErrorMessage } from "../session";
import { api } from "./api";
import type { LiftlogDB } from "./db";

/** Set for the sign-in screen after an account was deleted; read once. */
const DELETED_KEY = "liftlog.accountDeleted";

/** Codes are typed into the app, so signing in works in the iPhone Home Screen app too: a link would open Safari. */
export const CODE_LENGTH = 6;

export const sendCode = (email: string) => authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
export const signInWithCode = (email: string, otp: string) => authClient.signIn.emailOtp({ email, otp });

const SENT_KEY = "liftlog.codeSent";
const CODE_MS = 15 * 60_000;

/** Remembers that a sign-in code is on its way: iOS may close the app while its user reads the email. */
export const rememberCodeSent = (email: string, now = Date.now()) => localStorage.setItem(SENT_KEY, JSON.stringify({ email, at: now }));
export const forgetCodeSent = () => localStorage.removeItem(SENT_KEY);

/** The email a code was sent to, for as long as the code works. */
export function codeSentTo(now = Date.now()): string | null {
  try {
    const { email, at } = JSON.parse(localStorage.getItem(SENT_KEY) ?? "null") as { email: string; at: number };
    return typeof email === "string" && now - at < CODE_MS ? email : null;
  } catch {
    return null;
  }
}

const CODE_ERRORS: Record<string, string> = {
  INVALID_OTP: "That code isn't right. Try again.",
  OTP_EXPIRED: "That code is too old. Send a new one.",
  TOO_MANY_ATTEMPTS: "Too many tries. Send a new code.",
};
/** Why a code was refused, in our own words. */
export const codeErrorMessage = (error: { code?: string; status?: number; message?: string }) => CODE_ERRORS[error.code ?? ""] ?? authErrorMessage(error, "That code didn't work. Try again.");

export type PasskeyResult = { status: "added" } | { status: "confirm" } | { status: "failed"; message: string | null };

/** Set up a passkey here. "confirm" = it's been a while since sign-in, so the user must enter a code first. */
export async function addPasskey(): Promise<PasskeyResult> {
  // Passkeys are bound to the domain, so name them after it to tell old ones apart.
  const res = await authClient.passkey.addPasskey({ name: `${deviceName()} · ${location.hostname}` });
  if (!res?.error) return { status: "added" };
  if ("code" in res.error && res.error.code === "SESSION_NOT_FRESH") return { status: "confirm" };
  return { status: "failed", message: res.error.message ?? null };
}

/** Deletes the account for good, then everything about it on this device. */
export async function deleteAccount(db: LiftlogDB, code: string): Promise<void> {
  await api.send("DELETE", "/api/me", { code });
  await Promise.all(db.tables.map((t) => t.clear()));
  for (const key of Object.keys(localStorage)) if (key.startsWith("liftlog.") && key !== "liftlog.theme") localStorage.removeItem(key);
  sessionStorage.setItem(DELETED_KEY, "1");
}

export const accountWasDeleted = () => sessionStorage.getItem(DELETED_KEY) !== null;
export const forgetDeleted = () => sessionStorage.removeItem(DELETED_KEY);
