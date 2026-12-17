import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env";

const base = {
  DATABASE_URL: "postgres://x",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "https://liftlog.example",
  WEB_ORIGIN: "https://liftlog.example",
  RP_ID: "liftlog.example",
};

describe("loadEnv", () => {
  it("treats blank optional values as unset", () => {
    const env = loadEnv({ ...base, RESEND_API_KEY: "", MAIL_FROM: " " });
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.MAIL_FROM).toContain("@");
  });
});
