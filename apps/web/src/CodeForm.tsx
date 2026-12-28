import { useState, type FormEvent } from "react";
import { CODE_LENGTH, sendCode } from "./data/account";
import { authErrorMessage } from "./session";
import { Button } from "./ui";

/**
 * Enter the code that was emailed to `email`. `onCode` answers with an error to show, or null when
 * it worked. With `auto` the code is tried as soon as it is complete.
 */
export function CodeForm({
  email,
  submitLabel,
  busyLabel,
  destructive = false,
  auto = false,
  onResent,
  send = () => sendCode(email),
  onCode,
}: {
  email: string;
  submitLabel: string;
  busyLabel: string;
  destructive?: boolean;
  auto?: boolean;
  onResent?: () => void;
  /** Sends a new code; the one for signing in unless told otherwise. */
  send?: () => Promise<{ error?: { status?: number; message?: string } | null }>;
  onCode: (code: string) => Promise<string | null>;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  async function submit(value: string) {
    if (busy || value.length !== CODE_LENGTH) return;
    setBusy(true);
    setError(null);
    setResent(false);
    const problem = await onCode(value);
    setBusy(false);
    if (problem) {
      setError(problem);
      setCode("");
    }
  }

  async function resend() {
    setError(null);
    setCode("");
    const { error } = await send();
    if (error) setError(authErrorMessage(error, "Couldn't send a new code."));
    else {
      setResent(true);
      onResent?.();
    }
  }

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void submit(code);
      }}
      className="flex flex-col gap-3"
    >
      <input
        aria-label="Code from the email"
        data-autofocus
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder={"0".repeat(CODE_LENGTH)}
        value={code}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
          setCode(next);
          if (auto && next.length === CODE_LENGTH) void submit(next);
        }}
        className="w-full rounded-xl border border-border bg-surface-2 px-4 py-3.5 text-center text-2xl font-semibold tracking-[0.4em] tabular-nums outline-none placeholder:text-muted/40 focus:border-accent"
      />
      {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      <Button type="submit" disabled={busy || code.length !== CODE_LENGTH} className={destructive ? "!bg-danger" : ""}>
        {busy ? busyLabel : submitLabel}
      </Button>
      <button type="button" onClick={() => void resend()} className="py-1 text-sm font-semibold text-accent">
        Send a new code
      </button>
      {resent && <p role="status" className="text-center text-sm text-muted">A new code is on its way.</p>}
    </form>
  );
}
