import { useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { CodeForm } from "./CodeForm";
import { accountWasDeleted, codeErrorMessage, codeSentTo, forgetCodeSent, forgetDeleted, forgetPasskeyOffer, joinWithLink, offerPasskey, rememberCodeSent, sendCode, signInWithCode } from "./data/account";
import { apiErrorText } from "./data/api";
import { followRedirect } from "./oauth/flow";
import { capitalized, unlockName } from "./device";
import { authErrorMessage, usedBefore } from "./session";
import { Button, Card } from "./ui";

/** "k7qfm2xd" → "K7QF-M2XD". Long enough to stand on its own, without the email. */
const INVITE_CODE_LENGTH = 9;
const asInviteCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8).replace(/^(.{4})(?=.)/, "$1-");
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
 * Without one the phone shows a QR code for another device, so the invitation comes first.
 */
export function Login({ oauth = false, unreachable = false, notice }: { oauth?: boolean; unreachable?: boolean; notice?: string }) {
  const [email, setEmail] = useState(() => codeSentTo() ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent">(email ? "sent" : "idle");
  // The session check itself failed: say so up front instead of after a sign-in attempt.
  const [error, setError] = useState<string | null>(unreachable ? authErrorMessage(null, "") : null);
  const [known] = useState(() => oauth || usedBefore());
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

  /** The code belongs to one invitation, so it says who this is. */
  async function startWithCode(code: string) {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      offerPasskey();
      await joinWithLink(code);
    } catch (e) {
      forgetPasskeyOffer();
      setError(apiErrorText(e, "That code isn't right. Try again.", "Can't reach Crosscut right now. Try again in a minute."));
      setInviteCode("");
    }
    setBusy(false);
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
            <h2 className="text-center text-lg font-semibold">Enter the code from your invitation</h2>
            <p className="text-center text-sm text-muted">It's in the email you got. Or tap the button there, and you don't need the code.</p>
            <form onSubmit={(e) => { e.preventDefault(); void startWithCode(inviteCode); }} className="flex flex-col gap-3">
              <input
                aria-label="Code from the invitation"
                autoFocus
                autoCapitalize="characters"
                autoComplete="one-time-code"
                autoCorrect="off"
                spellCheck={false}
                placeholder="XXXX-XXXX"
                value={inviteCode}
                onChange={(e) => {
                  const next = asInviteCode(e.target.value);
                  setError(null);
                  setInviteCode(next);
                  if (next.length === INVITE_CODE_LENGTH && next !== inviteCode) void startWithCode(next);
                }}
                className={`${FIELD} text-center !text-2xl font-semibold tracking-[0.15em] placeholder:text-muted/40`}
              />
              {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
              <Button type="submit" disabled={busy || inviteCode.length !== INVITE_CODE_LENGTH}>{busy ? "Starting…" : "Start"}</Button>
            </form>
            <button type="button" onClick={() => { setError(null); setPage("email"); }} className="py-1 text-sm font-semibold text-accent">I can't find my invitation</button>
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
                <Button onClick={() => { setNoPasskey(false); setPage("new"); }}>I have an invitation</Button>
                <Button variant="secondary" onClick={passkeySignIn}>Sign in with {unlockName()}</Button>
                {!noPasskey && <p className="text-center text-sm text-muted">{capitalized(unlockName())} works once you've set it up for Crosscut.</p>}
              </>
            )}
            {noPasskey && (
              <div role="alert" className="flex flex-col gap-1 rounded-xl bg-surface-2 p-4 text-sm">
                <p className="font-semibold">Did you get a QR code?</p>
                <p className="text-muted">Then {unlockName()} isn't set up for Crosscut on this phone yet. {known ? "Use a code by email" : "Start with your invitation"}, and it works from then on.</p>
                <button type="button" onClick={() => { setNoPasskey(false); setPage(known ? "email" : "new"); }} className="self-start py-1 font-semibold text-accent">{known ? "Email me a code" : "I have an invitation"}</button>
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="text-center text-lg font-semibold">What's your email?</h2>
            <p className="text-center text-sm text-muted">
              {known ? "We send you a code to sign in with." : `We need it to send you a new code. Use the one you were invited with, and after that ${unlockName()} is all you need.`}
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
        {error && page !== "new" && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      </Card>
    </main>
  );
}
