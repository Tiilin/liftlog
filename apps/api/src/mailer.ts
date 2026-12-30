import { Resend } from "resend";

export interface Mailer {
  sendCode(to: string, code: string): Promise<void>;
  /** Tells the old address that the account has a new one. */
  sendEmailChanged(to: string, newEmail: string): Promise<void>;
  /** Returns false when no mail service is configured (the admin shares the link instead). */
  sendInvite?(to: string, inviter: string, invitation: { joinUrl: string; code: string }): Promise<boolean>;
}

/**
 * Branded templates live in Resend (sources in apps/api/emails/). They are
 * referenced by alias; if a template send fails we fall back to plain text so
 * nobody is ever locked out by a template problem.
 */
export const TEMPLATES = {
  code: "liftlog-code",
  invite: "liftlog-invitation",
} as const;

export const CODE_MINUTES = 15;

/** Users choose their own name, and it ends up in an email to someone else: keep it a name, not a message or markup. */
export const nameForEmail = (name: string) => name.replace(/[^\p{L}\p{M}\p{N} '-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim() || "A friend";

type SendArgs = Parameters<Resend["emails"]["send"]>;
export interface EmailClient {
  send(payload: SendArgs[0], options?: SendArgs[1]): Promise<{ error: { message: string } | null }>;
}

export function createMailer(apiKey: string | undefined, from: string, client?: EmailClient): Mailer {
  if (!apiKey && !client) {
    return {
      async sendCode(to, code) {
        console.log(`[dev] Code for ${to}: ${code}`);
      },
      async sendEmailChanged(to, newEmail) {
        console.log(`[dev] Told ${to} that the account now uses ${newEmail}`);
      },
      async sendInvite() {
        return false;
      },
    };
  }
  const emails: EmailClient = client ?? new Resend(apiKey).emails;

  async function sendWithFallback(
    template: { id: string; variables: Record<string, string | number> },
    plain: { subject: string; text: string },
    to: string,
  ) {
    const res = await emails.send({ from, to, template });
    if (!res.error) return;
    console.error(`Template ${template.id} failed, sending plain text: ${res.error.message}`);
    const plainRes = await emails.send({ from, to, ...plain });
    if (plainRes.error) throw new Error(`Resend: ${plainRes.error.message}`);
  }

  return {
    async sendCode(to, code) {
      await sendWithFallback(
        { id: TEMPLATES.code, variables: { CODE: code, USER_EMAIL_ADDRESS: to, EXPIRES_MINUTES: CODE_MINUTES } },
        {
          subject: `${code} is your Crosscut code`,
          text: `Your Crosscut code is ${code}\n\nEnter it in the app. It works for ${CODE_MINUTES} minutes. If you didn't ask for this, ignore this email and don't share the code.`,
        },
        to,
      );
    },
    // Plain text: rarely sent, and nothing in it to tap.
    async sendEmailChanged(to, newEmail) {
      const res = await emails.send({
        from,
        to,
        subject: "Your Crosscut email was changed",
        text: `Your Crosscut account now uses ${newEmail}. Codes for signing in go there from now on.\n\nIf that wasn't you, contact the person who invited you to Crosscut.`,
      });
      if (res.error) throw new Error(`Resend: ${res.error.message}`);
    },
    async sendInvite(to, name, { joinUrl, code }) {
      const inviter = nameForEmail(name);
      await sendWithFallback(
        { id: TEMPLATES.invite, variables: { INVITER_NAME: inviter, JOIN_URL: joinUrl, CODE: code, INVITEE_EMAIL: to } },
        {
          subject: `${inviter} invited you to Crosscut`,
          text: `${inviter} invited you to Crosscut, a simple workout tracker.\n\nOpen this link on your phone to get started:\n${joinUrl}\n\nAlready have Crosscut open? Tap "I have an invitation" and enter this code: ${code}\n\nThe link and the code are only for ${to}, so don't pass this email on.\n\nIf you weren't expecting this, you can ignore this email.`,
        },
        to,
      );
      return true;
    },
  };
}
