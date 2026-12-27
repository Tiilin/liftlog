import { Resend } from "resend";

export interface Mailer {
  sendCode(to: string, code: string): Promise<void>;
  sendMagicLink(to: string, url: string): Promise<void>;
  /** Returns false when no mail service is configured (the admin shares the link instead). */
  sendInvite?(to: string, inviter: string, appUrl: string): Promise<boolean>;
}

/**
 * Branded templates live in Resend (sources in apps/api/emails/). They are
 * referenced by alias; if a template send fails we fall back to plain text so
 * nobody is ever locked out by a template problem.
 */
export const TEMPLATES = {
  code: "liftlog-code",
  magicLink: "liftlog-magic-link",
  invite: "liftlog-invite",
} as const;

export const MAGIC_LINK_MINUTES = 15;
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
      async sendMagicLink(to, url) {
        console.log(`[dev] Magic link for ${to}: ${url}`);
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
    idempotencyKey?: string,
  ) {
    const res = await emails.send({ from, to, template }, idempotencyKey ? { idempotencyKey } : undefined);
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
          subject: `${code} is your Liftlog code`,
          text: `Your Liftlog code is ${code}\n\nEnter it in the app. It works for ${CODE_MINUTES} minutes. If you didn't ask for this, ignore this email and don't share the code.`,
        },
        to,
      );
    },
    async sendMagicLink(to, url) {
      const token = new URL(url).searchParams.get("token") ?? url;
      await sendWithFallback(
        { id: TEMPLATES.magicLink, variables: { SIGN_IN_URL: url, USER_EMAIL_ADDRESS: to, EXPIRES_MINUTES: MAGIC_LINK_MINUTES } },
        {
          subject: "Sign in to Liftlog",
          text: `Tap to sign in to Liftlog:\n\n${url}\n\nThe link expires in ${MAGIC_LINK_MINUTES} minutes. If you didn't ask for this, ignore this email.`,
        },
        to,
        `magic-link/${token}`,
      );
    },
    async sendInvite(to, name, appUrl) {
      const inviter = nameForEmail(name);
      await sendWithFallback(
        { id: TEMPLATES.invite, variables: { INVITER_NAME: inviter, APP_URL: appUrl, INVITEE_EMAIL: to } },
        {
          subject: `${inviter} invited you to Liftlog`,
          text: `${inviter} invited you to Liftlog, a simple workout tracker.\n\nOpen ${appUrl} on your phone and add it to your Home Screen. Open it from there, enter this email address (${to}) and tap "Email me a code".\n\nIf you weren't expecting this, you can ignore this email.`,
        },
        to,
      );
      return true;
    },
  };
}
