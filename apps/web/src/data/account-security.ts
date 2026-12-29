import { signedInDevicesResponseSchema, type SignedInDevice } from "@liftlog/shared";
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { z } from "zod";
import { authClient } from "../auth-client";
import { api } from "./api";

/** Where the user is signed in, this device first. */
export const fetchDevices = async (): Promise<SignedInDevice[]> => (await api.get("/api/me/devices", signedInDevicesResponseSchema)).devices;
export const signOutDevice = (id: string): Promise<void> => api.send("DELETE", `/api/me/devices/${encodeURIComponent(id)}`);
export const signOutOtherDevices = (): Promise<void> => api.send("DELETE", "/api/me/devices");

/** Sends a code to the address the account has now. */
export const startEmailChange = (newEmail: string): Promise<void> => api.send("POST", "/api/me/email", { newEmail });
/** The code from the old address. Sends one to the new address. */
export const confirmOldEmail = (newEmail: string, code: string): Promise<void> => api.send("POST", "/api/me/email/old", { newEmail, code });
/** Another code to the new address, once the old one is confirmed. */
export const resendNewEmailCode = (newEmail: string): Promise<void> => api.send("POST", "/api/me/email/resend", { newEmail });
/** The code from the new address. Changes it. */
export const confirmNewEmail = (newEmail: string, code: string): Promise<void> => api.send("POST", "/api/me/email/new", { newEmail, code });

/** For someone who can't open the old inbox: a passkey proves as much. False when it was cancelled or refused. */
export async function confirmWithPasskey(newEmail: string): Promise<boolean> {
  // Not `signIn.passkey()`: that would sign in to whichever account the passkey belongs to.
  const { data: optionsJSON } = await authClient.$fetch<PublicKeyCredentialRequestOptionsJSON>("/passkey/generate-authenticate-options", { method: "GET" });
  if (!optionsJSON) return false;
  const response = await startAuthentication({ optionsJSON }).catch(() => null);
  if (!response) return false;
  await api.send("POST", "/api/me/email/passkey", { newEmail, response });
  return true;
}

const KEY = "liftlog.emailChange";
const CHANGE_MS = 15 * 60_000;
const changeSchema = z.object({ newEmail: z.string(), step: z.enum(["old", "new"]), at: z.number() });
export type EmailChange = Omit<z.infer<typeof changeSchema>, "at">;

/** A change under way, for as long as its code works: iOS may close the app while its user reads the email. */
export function readEmailChange(now = Date.now()): EmailChange | null {
  try {
    const { at, ...change } = changeSchema.parse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    return now - at < CHANGE_MS ? change : null;
  } catch {
    return null;
  }
}
export function writeEmailChange(change: EmailChange | null, now = Date.now()): void {
  if (change) localStorage.setItem(KEY, JSON.stringify({ ...change, at: now }));
  else localStorage.removeItem(KEY);
}
