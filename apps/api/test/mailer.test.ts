import { describe, expect, it } from "vitest";
import { createMailer, TEMPLATES, type EmailClient } from "../src/mailer";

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
