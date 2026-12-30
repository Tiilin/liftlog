import { useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { CodeForm } from "./CodeForm";
import { CODE_LENGTH, accountWasDeleted, codeErrorMessage, codeSentTo, forgetCodeSent, forgetDeleted, offerPasskey, rememberCodeSent, sendCode, signInWithCode } from "./data/account";
import { followRedirect } from "./oauth/flow";
import { capitalized, unlockName } from "./device";
import { authErrorMessage, usedBefore } from "./session";
import { Button, Card } from "./ui";

const FIELD = "rounded-xl border border-border bg-surface-2 px-4 py-3.5 text-base outline-none focus:border-accent";

export function Brand({ line }: { line: string }) {
  return (
    <header className="text-center">
      <img src="/favicon.svg" alt="" className="mx-auto mb-4 h-16 w-16" />
      <h1 className="text-3xl font-bold">Crosscut</h1>
      <p className="mt-1 text-muted">{line}</p>
    </header>
  );
}

/**
 * On a phone nobody has signed in on, Face ID can only open Crosscut if the account already has a passkey.
 * Without one the phone shows a QR code for another device, so being new here comes first.
 */
export function Login({ oauth = false, unreachable = false, notice }: { oauth?: boolean; unreachable?: boolean; notice?: string }) {
  const [email, setEmail] = useState(() => codeSentTo() ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent">(email ? "sent" : "idle");
  // The session check itself failed: say so up front instead of after a sign-in attempt.
  const [error, setError] = useState<string | null>(unreachable ? authErrorMessage(null, "") : null);
  const [known] = useState(usedBefore);
  const [page, setPage] = useState<"start" | "new" | "email">("start");
  const [inviteCode, setInviteCode] = useState("");
  /** Face ID was closed or found nothing: the browser doesn't say which. */
  const [noPasskey, setNoPasskey] = useState(false);
  const [busy, setBusy] = useState(false);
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
    if (!oauth) offerPasskey();
    if (oauth && !followRedirect(res.data)) window.location.reload();
    return null;
  }

  async function startWithCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const problem = await enterCode(inviteCode);
    setBusy(false);
    if (problem) {
      setError(problem);
      setInviteCode("");
    }
  }

  async function passkeySignIn() {
    setError(null);
    setNoPasskey(false);
    const res = await authClient.signIn.passkey();
    if (res?.error?.status === 400) setNoPasskey(true);
    else if (res?.error) setError(authErrorMessage(res.error, "Passkey sign-in failed"));
    else if (oauth && !followRedirect(res?.data)) window.location.reload();
  }

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10">
      <Brand line={oauth ? "Sign in to connect your training data." : sharedExercise ? "Sign in to see this exercise." : "Every week leaves a ring."} />

      {notice && <p role="status" className="rounded-2xl bg-surface p-4 text-center">{notice}</p>}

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
            <button type="button" onClick={() => { forgetCodeSent(); setState("idle"); setPage("email"); }} className="py-1 text-sm font-semibold text-muted">
              Use another email
            </button>
          </>
        ) : page === "new" ? (
          <>
            <h2 className="text-center text-lg font-semibold">Welcome</h2>
            <p className="text-center text-sm text-muted">Your invitation email has a button that starts right away. You can also type the code from it here.</p>
            <form onSubmit={(e) => void startWithCode(e)} className="flex flex-col gap-3">
              <input
                aria-label="Email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={FIELD}
              />
              <input
                aria-label="Code from the invitation"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Code from the invitation"
                value={inviteCode}
                onChange={(e) => { setError(null); setInviteCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH)); }}
                className={FIELD}
              />
              <Button type="submit" disabled={busy || !email.trim() || inviteCode.length !== CODE_LENGTH}>{busy ? "Starting…" : "Start"}</Button>
            </form>
            <button type="button" onClick={() => { setError(null); setPage("email"); }} className="py-1 text-sm font-semibold text-accent">I can't find the code</button>
            <button type="button" onClick={() => { setError(null); setPage("start"); }} className="py-1 text-sm font-semibold text-muted">Back</button>
          </>
        ) : page === "start" ? (
          <>
            {known ? (
              <>
                <Button onClick={passkeySignIn}>Sign in with {unlockName()}</Button>
                <Button variant="secondary" onClick={() => setPage("email")}>Email me a code instead</Button>
              </>
            ) : (
              <>
                <Button onClick={() => { setNoPasskey(false); setPage("new"); }}>I'm new here</Button>
                <Button variant="secondary" onClick={passkeySignIn}>Sign in with {unlockName()}</Button>
                {!noPasskey && <p className="text-center text-sm text-muted">{capitalized(unlockName())} works once you've set it up for Crosscut.</p>}
              </>
            )}
            {noPasskey && (
              <div role="alert" className="flex flex-col gap-1 rounded-xl bg-surface-2 p-4 text-sm">
                <p className="font-semibold">Did you get a QR code?</p>
                <p className="text-muted">Then {unlockName()} isn't set up for Crosscut on this phone yet. Start with your email, and it works from then on.</p>
                <button type="button" onClick={() => { setNoPasskey(false); setPage(known ? "email" : "new"); }} className="self-start py-1 font-semibold text-accent">Start with your email</button>
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="text-center text-lg font-semibold">What's your email?</h2>
            <p className="text-center text-sm text-muted">
              {known ? "We send you a code to sign in with." : `Use the one you were invited with. We send you a code, and after that ${unlockName()} is all you need.`}
            </p>
            <form onSubmit={requestCode} className="flex flex-col gap-3">
              <label htmlFor="email" className="sr-only">Email</label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={FIELD}
              />
              <Button type="submit" disabled={state === "sending"}>
                {state === "sending" ? "Sending…" : "Email me a code"}
              </Button>
            </form>
            <button type="button" onClick={() => { setError(null); setNoPasskey(false); setPage("start"); }} className="py-1 text-sm font-semibold text-muted">Back</button>
          </>
        )}
        {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      </Card>
    </main>
  );
}
