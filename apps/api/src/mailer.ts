import { Resend } from "resend";

export interface Mailer {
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
  magicLink: "liftlog-magic-link",
  invite: "liftlog-invite",
} as const;

export const MAGIC_LINK_MINUTES = 15;

type SendArgs = Parameters<Resend["emails"]["send"]>;
export interface EmailClient {
  send(payload: SendArgs[0], options?: SendArgs[1]): Promise<{ error: { message: string } | null }>;
}

export function createMailer(apiKey: string | undefined, from: string, client?: EmailClient): Mailer {
  if (!apiKey && !client) {
    return {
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
    async sendInvite(to, inviter, appUrl) {
      await sendWithFallback(
        { id: TEMPLATES.invite, variables: { INVITER_NAME: inviter, APP_URL: appUrl, INVITEE_EMAIL: to } },
        {
          subject: `${inviter} invited you to Liftlog`,
          text: `${inviter} invited you to Liftlog, a simple workout tracker.\n\nOpen ${appUrl} on your phone, enter this email address (${to}) and tap "Email me a sign-in link". Then add the app to your Home Screen and set up Face ID.\n\nIf you weren't expecting this, you can ignore this email.`,
        },
        to,
      );
      return true;
    },
  };
}
