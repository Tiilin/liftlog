import { Resend } from "resend";

export interface Mailer {
  sendMagicLink(to: string, url: string): Promise<void>;
  /** Returns false when no mail service is configured (the admin shares the link instead). */
  sendInvite?(to: string, inviter: string, appUrl: string): Promise<boolean>;
}

export function createMailer(apiKey: string | undefined, from: string): Mailer {
  if (!apiKey) {
    return {
      async sendMagicLink(to, url) {
        console.log(`[dev] Magic link for ${to}: ${url}`);
      },
      async sendInvite() {
        return false;
      },
    };
  }
  const resend = new Resend(apiKey);
  return {
    async sendMagicLink(to, url) {
      const { error } = await resend.emails.send({
        from,
        to,
        subject: "Sign in to Liftlog",
        text: `Tap to sign in to Liftlog:\n\n${url}\n\nThe link expires in 15 minutes. If you didn't ask for this, ignore this email.`,
      });
      if (error) throw new Error(`Resend: ${error.message}`);
    },
    async sendInvite(to, inviter, appUrl) {
      const { error } = await resend.emails.send({
        from,
        to,
        subject: `${inviter} invited you to Liftlog`,
        text: `${inviter} invited you to Liftlog, a simple workout tracker.\n\nOpen ${appUrl} on your phone, enter this email address (${to}) and tap "Email me a sign-in link". Then add the app to your Home Screen and set up Face ID.\n\nIf you weren't expecting this, you can ignore this email.`,
      });
      if (error) throw new Error(`Resend: ${error.message}`);
      return true;
    },
  };
}
