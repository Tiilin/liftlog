import { Resend } from "resend";

export interface Mailer {
  sendMagicLink(to: string, url: string): Promise<void>;
}

export function createMailer(apiKey: string | undefined, from: string): Mailer {
  if (!apiKey) {
    return {
      async sendMagicLink(to, url) {
        console.log(`[dev] Magic link for ${to}: ${url}`);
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
  };
}
