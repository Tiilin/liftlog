import { useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { CodeForm } from "./CodeForm";
import { accountWasDeleted, codeErrorMessage, codeSentTo, forgetCodeSent, forgetDeleted, rememberCodeSent, sendCode, signInWithCode } from "./data/account";
import { followRedirect } from "./oauth/flow";
import { unlockName } from "./device";
import { authErrorMessage } from "./session";
import { Button, Card } from "./ui";

export function Login({ oauth = false, unreachable = false }: { oauth?: boolean; unreachable?: boolean }) {
  const [email, setEmail] = useState(() => codeSentTo() ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent">(email ? "sent" : "idle");
  // The session check itself failed: say so up front instead of after a sign-in attempt.
  const [error, setError] = useState<string | null>(unreachable ? authErrorMessage(null, "") : null);
  const [deleted] = useState(accountWasDeleted);
  const sharedExercise = /^\/exercises\/[0-9a-f-]{36}$/.test(window.location.pathname);

  async function requestCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    forgetDeleted();
    const { error } = await sendCode(email.trim());
    if (error) setError(authErrorMessage(error, "Could not send the code"));
    else rememberCodeSent(email.trim());
    setState(error ? "idle" : "sent");
  }

  async function enterCode(code: string): Promise<string | null> {
    const res = await signInWithCode(email.trim(), code);
    if (res.error) return codeErrorMessage(res.error);
    forgetCodeSent();
    if (oauth && !followRedirect(res.data)) window.location.reload();
    return null;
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
        <h1 className="text-3xl font-bold">Crosscut</h1>
        <p className="mt-1 text-muted">
          {oauth
            ? "Sign in to connect your training data."
            : sharedExercise
              ? "Sign in to see this exercise."
              : "Every week leaves a ring."}
        </p>
      </header>

      {deleted && (
        <p role="status" className="rounded-2xl bg-surface p-4 text-center">
          Your account and everything in it has been deleted. Thanks for training with Crosscut.
        </p>
      )}

      <Card className="flex flex-col gap-3">
        {state === "sent" ? (
          <>
            <h2 className="text-center text-lg font-semibold">Check your email</h2>
            <p className="text-center text-sm text-muted">
              If <strong className="text-fg">{email.trim()}</strong> is invited, a 6-digit code is on its way. It works for 15 minutes.
            </p>
            <CodeForm email={email.trim()} submitLabel="Sign in" busyLabel="Signing in…" auto onResent={() => rememberCodeSent(email.trim())} onCode={enterCode} />
            <button type="button" onClick={() => { forgetCodeSent(); setState("idle"); }} className="py-1 text-sm font-semibold text-muted">
              Use another email
            </button>
          </>
        ) : (
          <>
            <Button onClick={passkeySignIn}>Sign in with {unlockName()}</Button>
            <p className="text-center text-sm text-muted">First time here, or can't use {unlockName()}? Get a code by email.</p>
            <form onSubmit={requestCode} className="flex flex-col gap-3">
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
                {state === "sending" ? "Sending…" : "Email me a code"}
              </Button>
            </form>
          </>
        )}
        {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      </Card>
    </main>
  );
}
