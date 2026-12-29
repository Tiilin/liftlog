import { beforeEach, describe, expect, it } from "vitest";
import { authErrorMessage, readCachedUser, resolveSession, writeCachedUser } from "./session";

const tim = { id: "u1", email: "tim@example.com", name: "Tim" };

describe("resolveSession", () => {
  it("signs in with the server's user", () => {
    expect(resolveSession({ data: { user: tim }, isPending: false, error: null }, null)).toEqual({ status: "signedIn", user: tim, offline: false });
  });

  it("keeps the cached user when the session check fails (API down, 502)", () => {
    expect(resolveSession({ data: null, isPending: false, error: { status: 502 } }, tim)).toEqual({ status: "signedIn", user: tim, offline: true });
  });

  it("shows sign-in, marked unreachable, when the check fails and nobody signed in before", () => {
    expect(resolveSession({ data: null, isPending: false, error: { status: 502 } }, null)).toEqual({ status: "signedOut", unreachable: true });
  });

  it("signs out only on a definite no-session answer", () => {
    expect(resolveSession({ data: null, isPending: false, error: null }, tim)).toEqual({ status: "signedOut", unreachable: false });
  });

  it("opens straight into the app with the cached user while the check runs", () => {
    expect(resolveSession({ data: null, isPending: true, error: null }, tim)).toEqual({ status: "signedIn", user: tim, offline: false });
    expect(resolveSession({ data: null, isPending: true, error: null }, null)).toEqual({ status: "pending" });
  });
});

describe("cached user", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips and clears", () => {
    writeCachedUser(tim);
    expect(readCachedUser()).toEqual(tim);
    writeCachedUser(null);
    expect(readCachedUser()).toBeNull();
  });

  it("ignores junk", () => {
    localStorage.setItem("liftlog.user", "{not json");
    expect(readCachedUser()).toBeNull();
  });
});

describe("authErrorMessage", () => {
  it("says the server is unreachable on 5xx or network errors instead of blaming the passkey", () => {
    expect(authErrorMessage({ status: 502 }, "Passkey sign-in failed")).toBe("Can't reach Crosscut right now. Try again in a minute.");
    expect(authErrorMessage({ status: 0 }, "x")).toMatch(/Can't reach/);
  });

  it("keeps real rejections", () => {
    expect(authErrorMessage({ status: 400, message: "Passkey not found" }, "Passkey sign-in failed")).toBe("Passkey not found");
    expect(authErrorMessage({ status: 400 }, "Passkey sign-in failed")).toBe("Passkey sign-in failed");
  });
});
