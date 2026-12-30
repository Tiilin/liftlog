import { useState } from "react";
import { authClient } from "./auth-client";
import { restart } from "./restart";

/**
 * The signed-in user, kept across a server outage. Offline-first: when the session check fails
 * (offline, API asleep or down, a 5xx from the proxy) the app keeps the last known user and works
 * from Dexie instead of showing the sign-in screen. Only a definite "no session" from the server
 * (a successful response with no session) signs the app out.
 */
export interface CachedUser {
  id: string;
  email: string;
  name: string | null;
}

const KEY = "liftlog.user";
const USED_KEY = "liftlog.usedBefore";

/** Whether anyone has been signed in here. Kept after signing out, so the sign-in page knows if this phone is new. */
export const usedBefore = () => localStorage.getItem(USED_KEY) !== null;

export function readCachedUser(storage: Storage = localStorage): CachedUser | null {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? "null") as Partial<CachedUser> | null;
    return v && typeof v.id === "string" && typeof v.email === "string" ? { id: v.id, email: v.email, name: v.name ?? null } : null;
  } catch {
    return null;
  }
}

export function writeCachedUser(user: CachedUser | null, storage: Storage = localStorage): void {
  if (user) {
    storage.setItem(KEY, JSON.stringify(user));
    storage.setItem(USED_KEY, "1");
  } else storage.removeItem(KEY);
}

export type SessionState =
  | { status: "pending" }
  | { status: "signedOut"; unreachable: boolean }
  | { status: "signedIn"; user: CachedUser; offline: boolean };

/** Pure decision used by `useAppSession`, exported for tests. */
export function resolveSession(
  result: { data: { user: { id: string; email: string; name?: string | null } } | null; isPending: boolean; error: unknown },
  cached: CachedUser | null,
): SessionState {
  if (result.data) {
    const { id, email, name } = result.data.user;
    return { status: "signedIn", user: { id, email, name: name ?? null }, offline: false };
  }
  if (result.error) return cached ? { status: "signedIn", user: cached, offline: true } : { status: "signedOut", unreachable: true };
  // While the first check runs, show the cached user right away instead of a spinner.
  if (result.isPending) return cached ? { status: "signedIn", user: cached, offline: false } : { status: "pending" };
  return { status: "signedOut", unreachable: false };
}

/**
 * The session, where only the first check counts as pending. Better Auth checks again each time the
 * app is resumed; while signed out that would take the sign-in page away from someone who comes
 * back from their mail with a code.
 */
export function useSessionCheck() {
  const result = authClient.useSession();
  const [answered, setAnswered] = useState(false);
  if (!result.isPending && !answered) setAnswered(true);
  return { ...result, isPending: result.isPending && !answered };
}

export function useAppSession(): SessionState {
  const result = useSessionCheck();
  const state = resolveSession(result, readCachedUser());
  if (result.data && state.status === "signedIn" && !signingOut) {
    const c = readCachedUser();
    if (!c || c.id !== state.user.id || c.email !== state.user.email || c.name !== state.user.name) writeCachedUser(state.user);
  } else if (state.status === "signedOut" && !state.unreachable) {
    writeCachedUser(null);
  }
  return state;
}

/** Sign out on purpose: forget the cached user too, so the app doesn't come back signed in. */
let signingOut = false;

export async function signOut(): Promise<void> {
  // Renders with the old session must not write the user back while the request runs.
  signingOut = true;
  writeCachedUser(null);
  try {
    await authClient.signOut();
  } finally {
    writeCachedUser(null);
  }
  // Start over from a clean page: the session store may still hold the old user after an error.
  restart();
}

/** User-facing text for a failed auth call: tell "server unreachable" apart from a real rejection. */
export function authErrorMessage(error: { status?: number; message?: string } | null | undefined, fallback: string): string {
  const status = error?.status ?? 0;
  if (status === 0 || status >= 500) return "Can't reach Crosscut right now. Try again in a minute.";
  return error?.message || fallback;
}
