import { useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { followRedirect } from "./oauth/flow";
import { unlockName } from "./device";
import { authErrorMessage } from "./session";
import { Button, Card } from "./ui";

export function Login({ oauth = false, unreachable = false }: { oauth?: boolean; unreachable?: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  // The session check itself failed: say so up front instead of after a sign-in attempt.
  const [error, setError] = useState<string | null>(unreachable ? authErrorMessage(null, "") : null);
  const sharedExercise = /^\/exercises\/[0-9a-f-]{36}$/.test(window.location.pathname);

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    // Come back to this page after the link is opened: the OAuth flow (with its query), or a shared
    // link such as /exercises/<id> that was opened while signed out.
    const callbackURL = window.location.pathname + window.location.search;
    const { error } = await authClient.signIn.magicLink({ email, callbackURL });
    if (error) {
      setError(authErrorMessage(error, "Could not send link"));
      setState("idle");
    } else {
      setState("sent");
    }
  }

  async function passkeySignIn() {
    setError(null);
    const res = await authClient.signIn.passkey();
    if (res?.error) setError(authErrorMessage(res.error, "Passkey sign-in failed"));
    else if (oauth && !followRedirect(res?.data)) window.location.reload();
  }

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10">
      <header className="text-center">
        <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-16 w-16" />
        <h1 className="text-3xl font-bold">Liftlog</h1>
        <p className="mt-1 text-muted">
          {oauth
            ? "Sign in to connect your training data."
            : sharedExercise
              ? "Sign in to see this exercise."
              : "Track every set."}
        </p>
      </header>

      <Card className="flex flex-col gap-3">
        <Button onClick={passkeySignIn}>Sign in with {unlockName()}</Button>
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
        {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      </Card>
    </main>
  );
}
