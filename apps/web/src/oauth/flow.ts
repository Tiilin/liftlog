/** Helpers for the OAuth pages Claude (or another MCP client) sends the user to. */

const SIGNING_PARAMS = ["sig", "exp", "ba_iat", "ba_pl"];

/** The original authorization request, without the server's signature params. */
export function originalAuthorizeQuery(search = window.location.search): string {
  const q = new URLSearchParams(search);
  for (const p of [...q.keys()]) if (SIGNING_PARAMS.includes(p) || p.startsWith("ba_")) q.delete(p);
  return q.toString();
}

/** Restart authorization now that there is a session; the server continues to consent. */
export function resumeAuthorize() {
  window.location.assign(`/api/auth/oauth2/authorize?${originalAuthorizeQuery()}`);
}

export function followRedirect(data: unknown): boolean {
  const url = (data as { url?: unknown } | null)?.url;
  if (typeof url === "string" && url) {
    window.location.assign(url);
    return true;
  }
  return false;
}

export const SCOPE_TEXT: Record<string, string> = {
  "liftlog:read": "See your workouts, routines, exercises and progress",
  "liftlog:write": "Create and change routines in Crosscut",
  openid: "Know who you are in Crosscut",
  profile: "See your name",
  email: "See your email address",
  offline_access: "Stay connected until you disconnect it",
};
