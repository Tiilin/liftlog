import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { CodeForm } from "./CodeForm";
import { confirmNewEmail, confirmOldEmail, confirmWithPasskey, readEmailChange, resendNewEmailCode, startEmailChange, writeEmailChange, type EmailChange } from "./data/account-security";
import { fetchMe } from "./data/admin";
import { ApiError, apiErrorText } from "./data/api";
import { unlockName } from "./device";
import { Button, Card } from "./ui";

const OFFLINE = "Can't reach Crosscut right now. Try again in a minute.";
const FALLBACK = "That didn't work. Try again.";
const problem = (e: unknown) => apiErrorText(e, FALLBACK, OFFLINE);

/**
 * Settings → Account → Change email: the new address, a code from the old one (or Face ID, for
 * someone who lost that inbox), then a code from the new one. Nothing changes before the last step.
 */
export function ChangeEmail({ email }: { email: string }) {
  const [change, setChange] = useState(readEmailChange);
  const [newEmail, setNewEmail] = useState(change?.newEmail ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changedFrom, setChangedFrom] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const passkeys = authClient.useListPasskeys();
  const unlock = unlockName();

  useEffect(() => {
    fetchMe().then((me) => setIsAdmin(me.isAdmin), () => undefined);
  }, []);

  const go = (next: EmailChange | null) => {
    writeEmailChange(next);
    setChange(next);
    setError(null);
  };

  async function start(e: FormEvent) {
    e.preventDefault();
    const to = newEmail.trim().toLowerCase();
    if (to === email.toLowerCase()) return setError("That's the address you have now.");
    setBusy(true);
    try {
      await startEmailChange(to);
      go({ newEmail: to, step: "old" });
    } catch (err) {
      setError(problem(err));
    }
    setBusy(false);
  }

  /** For the code forms: null when it worked, else what to show. */
  const attempt = async (act: () => Promise<void>) => {
    try {
      await act();
      return null;
    } catch (e) {
      return problem(e);
    }
  };
  /** Sends a code again, in the shape `CodeForm` expects. */
  const again = (act: () => Promise<void>) => async () => {
    try {
      await act();
      return { error: null };
    } catch (e) {
      return { error: e instanceof ApiError ? { status: e.status, message: e.userMessage ?? FALLBACK } : { status: 0 } };
    }
  };

  if (changedFrom) {
    return (
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Your email is changed</h2>
        <p role="status" className="text-sm text-muted">
          From now on, codes go to <strong className="break-words text-fg">{email}</strong>. We also let {changedFrom} know.
        </p>
        <Button onClick={() => history.back()}>Done</Button>
      </Card>
    );
  }

  if (!change) {
    return (
      <Card>
        <form onSubmit={(e) => void start(e)} className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            You sign in with <strong className="break-words text-fg">{email}</strong> now. Your workouts and friends stay as they are.
          </p>
          <label htmlFor="new-email" className="font-semibold">New email</label>
          <input
            id="new-email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            className="rounded-xl border border-border bg-surface-2 px-4 py-3.5 text-base outline-none focus:border-accent"
          />
          {isAdmin && <p className="text-sm text-muted">You're an admin through your current address. Add the new one to ADMIN_EMAILS in Render first, or you lose the admin pages.</p>}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Continue"}</Button>
        </form>
      </Card>
    );
  }

  const to = change.newEmail;
  const old = change.step === "old";
  return (
    <Card className="flex flex-col gap-3">
      <p className="text-center text-sm font-semibold text-muted">Step {old ? 1 : 2} of 2</p>
      <h2 className="text-center text-lg font-semibold">{old ? "Confirm it's you" : "Confirm the new address"}</h2>
      <p className="text-center text-sm text-muted">
        Enter the code we sent to {old ? "your current address" : "your new address"}, <strong className="break-words text-fg">{old ? email : to}</strong>.
      </p>
      <CodeForm
        key={change.step}
        email={old ? email : to}
        submitLabel={old ? "Continue" : "Change email"}
        busyLabel="Checking…"
        auto
        send={again(() => (old ? startEmailChange(to) : resendNewEmailCode(to)))}
        onResent={() => writeEmailChange(change)}
        onCode={(code) =>
          attempt(async () => {
            if (old) {
              await confirmOldEmail(to, code);
              return go({ newEmail: to, step: "new" });
            }
            await confirmNewEmail(to, code);
            setChangedFrom(email);
            go(null);
            authClient.$store.notify("$sessionSignal");
          })
        }
      />
      {old && !!passkeys.data?.length && (
        <button
          type="button"
          onClick={async () => {
            setError(null);
            try {
              if (await confirmWithPasskey(to)) go({ newEmail: to, step: "new" });
              else setError(`${unlock} didn't work. Try again.`);
            } catch (e) {
              setError(problem(e));
            }
          }}
          className="py-1 text-sm font-semibold text-accent"
        >
          Can't open that inbox? Use {unlock}
        </button>
      )}
      {!old && <p className="text-center text-xs text-muted">Nothing there? Look in spam, and check the spelling. An address that already has a Crosscut account can't be used.</p>}
      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      <button type="button" onClick={() => go(null)} className="py-1 text-sm font-semibold text-muted">
        {old ? "Cancel" : "Use another address"}
      </button>
    </Card>
  );
}
