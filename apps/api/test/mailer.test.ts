import { describe, expect, it } from "vitest";
import { createMailer, nameForEmail, TEMPLATES, type EmailClient } from "../src/mailer";

function fakeClient(failTemplates = false) {
  const calls: Record<string, unknown>[] = [];
  const client: EmailClient = {
    async send(payload) {
      calls.push(payload as unknown as Record<string, unknown>);
      const usesTemplate = "template" in (payload as object);
      return { error: failTemplates && usesTemplate ? { message: "template not found" } : null };
    },
  };
  return { client, calls };
}

const INVITATION = { joinUrl: "https://liftlog.lindb.se/join/abc", code: "K7QF-M2XD" };

describe("mailer", () => {
  it("sends the code template, and the code in plain text when that fails", async () => {
    const ok = fakeClient();
    await createMailer(undefined, "x@y.se", ok.client).sendCode("tim@example.com", "012345");
    expect(ok.calls).toMatchObject([{ to: "tim@example.com", template: { id: TEMPLATES.code, variables: { CODE: "012345", EXPIRES_MINUTES: 15 } } }]);
    const failing = fakeClient(true);
    await createMailer(undefined, "x@y.se", failing.client).sendCode("tim@example.com", "012345");
    expect(failing.calls[1]).toMatchObject({ subject: "012345 is your Crosscut code", text: expect.stringContaining("012345") });
  });

  it("keeps markup, links and long messages out of the inviter's name", async () => {
    expect(nameForEmail("Åsa O'Neil-Ek")).toBe("Åsa O'Neil-Ek");
    expect(nameForEmail('<a href="https://evil.example">Win</a>')).not.toMatch(/[<>"/:.]/);
    expect(nameForEmail("x".repeat(200))).toHaveLength(40);
    expect(nameForEmail("<>")).toBe("A friend");
    const { client, calls } = fakeClient();
    await createMailer(undefined, "x@y.se", client).sendInvite!("anna@example.com", "<b>Tim</b>", INVITATION);
    expect(JSON.stringify(calls)).not.toContain("<b>");
  });

  it("tells the old address about a new one", async () => {
    const { client, calls } = fakeClient();
    await createMailer(undefined, "x@y.se", client).sendEmailChanged("tim@example.com", "tim.new@example.com");
    expect(calls).toMatchObject([{ to: "tim@example.com", text: expect.stringContaining("tim.new@example.com") }]);
  });

  it("sends the invite template", async () => {
    const { client, calls } = fakeClient();
    expect(await createMailer(undefined, "x@y.se", client).sendInvite!("anna@example.com", "Timothy", INVITATION)).toBe(true);
    expect(calls[0]).toMatchObject({ template: { id: TEMPLATES.invite, variables: { INVITER_NAME: "Timothy", JOIN_URL: INVITATION.joinUrl, CODE: INVITATION.code, INVITEE_EMAIL: "anna@example.com" } } });
  });
});
