import { describe, expect, it } from "vitest";
import { createMailer, nameForEmail, TEMPLATES, type EmailClient } from "../src/mailer";

function fakeClient(failTemplates = false) {
  const calls: Record<string, unknown>[] = [];
  const keys: (string | undefined)[] = [];
  const client: EmailClient = {
    async send(payload, options) {
      calls.push(payload as unknown as Record<string, unknown>);
      keys.push(options?.idempotencyKey);
      const usesTemplate = "template" in (payload as object);
      return { error: failTemplates && usesTemplate ? { message: "template not found" } : null };
    },
  };
  return { client, calls, keys };
}

describe("mailer", () => {
  it("sends the branded magic-link template with variables and an idempotency key", async () => {
    const { client, calls, keys } = fakeClient();
    await createMailer(undefined, "Liftlog <login@liftlog.lindb.se>", client).sendMagicLink(
      "tim@example.com",
      "https://liftlog.lindb.se/api/auth/magic-link/verify?token=abc",
    );
    expect(calls).toEqual([
      {
        from: "Liftlog <login@liftlog.lindb.se>",
        to: "tim@example.com",
        template: {
          id: TEMPLATES.magicLink,
          variables: { SIGN_IN_URL: "https://liftlog.lindb.se/api/auth/magic-link/verify?token=abc", USER_EMAIL_ADDRESS: "tim@example.com", EXPIRES_MINUTES: 15 },
        },
      },
    ]);
    expect(keys).toEqual(["magic-link/abc"]);
  });

  it("sends the code template, and the code in plain text when that fails", async () => {
    const ok = fakeClient();
    await createMailer(undefined, "x@y.se", ok.client).sendCode("tim@example.com", "012345");
    expect(ok.calls).toMatchObject([{ to: "tim@example.com", template: { id: TEMPLATES.code, variables: { CODE: "012345", EXPIRES_MINUTES: 15 } } }]);
    const failing = fakeClient(true);
    await createMailer(undefined, "x@y.se", failing.client).sendCode("tim@example.com", "012345");
    expect(failing.calls[1]).toMatchObject({ text: expect.stringContaining("012345") });
  });

  it("keeps markup, links and long messages out of the inviter's name", async () => {
    expect(nameForEmail("Åsa O'Neil-Ek")).toBe("Åsa O'Neil-Ek");
    expect(nameForEmail('<a href="https://evil.example">Win</a>')).not.toMatch(/[<>"/:.]/);
    expect(nameForEmail("x".repeat(200))).toHaveLength(40);
    expect(nameForEmail("<>")).toBe("A friend");
    const { client, calls } = fakeClient();
    await createMailer(undefined, "x@y.se", client).sendInvite!("anna@example.com", "<b>Tim</b>", "https://liftlog.lindb.se");
    expect(JSON.stringify(calls)).not.toContain("<b>");
  });

  it("sends the invite template", async () => {
    const { client, calls } = fakeClient();
    expect(await createMailer(undefined, "x@y.se", client).sendInvite!("anna@example.com", "Timothy", "https://liftlog.lindb.se")).toBe(true);
    expect(calls[0]).toMatchObject({ template: { id: TEMPLATES.invite, variables: { INVITER_NAME: "Timothy", APP_URL: "https://liftlog.lindb.se", INVITEE_EMAIL: "anna@example.com" } } });
  });

  it("falls back to plain text when the template send fails", async () => {
    const { client, calls } = fakeClient(true);
    await createMailer(undefined, "x@y.se", client).sendMagicLink("tim@example.com", "https://x.se/verify?token=t");
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ subject: "Sign in to Liftlog", text: expect.stringContaining("https://x.se/verify?token=t") });
  });
});
