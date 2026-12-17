import { useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { Button, Card } from "./ui";

export function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: "/" });
    if (error) {
      setError(error.message ?? "Could not send link");
      setState("idle");
    } else {
      setState("sent");
    }
  }

  async function passkeySignIn() {
    setError(null);
    const res = await authClient.signIn.passkey();
    if (res?.error) setError(res.error.message ?? "Passkey sign-in failed");
  }

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10">
      <header className="text-center">
        <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-16 w-16" />
        <h1 className="text-3xl font-bold">Liftlog</h1>
        <p className="mt-1 text-muted">Track every set.</p>
      </header>

      <Card className="flex flex-col gap-3">
        <Button onClick={passkeySignIn}>Sign in with Face ID</Button>
        <p className="text-center text-sm text-muted">First time here? Get a sign-in link.</p>
        {state === "sent" ? (
          <p role="status" className="rounded-xl bg-surface-2 p-4 text-center">
            If <strong>{email}</strong> is invited, a sign-in link is on its way. Check your inbox.
          </p>
        ) : (
          <form onSubmit={sendLink} className="flex flex-col gap-3">
            <label htmlFor="email" className="sr-only">Email</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email webauthn"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-border bg-surface-2 px-4 py-3.5 text-base outline-none focus:border-accent"
            />
            <Button type="submit" variant="secondary" disabled={state === "sending"}>
              {state === "sending" ? "Sending…" : "Email me a sign-in link"}
            </Button>
          </form>
        )}
        {error && <p role="alert" className="text-center text-sm text-red-400">{error}</p>}
      </Card>
    </main>
  );
}
