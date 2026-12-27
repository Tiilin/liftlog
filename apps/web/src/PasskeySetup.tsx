import { useState } from "react";
import { CodeForm } from "./CodeForm";
import { addPasskey, codeErrorMessage, sendCode, signInWithCode } from "./data/account";
import { capitalized, unlockName } from "./device";
import { authErrorMessage } from "./session";
import { Sheet } from "./sheet";
import { Button } from "./ui";

/**
 * Button that sets up a passkey on this device. The server only allows it soon after signing in, so
 * later on it first asks for a code from the email and then carries on.
 */
export function PasskeySetup({ email, label, variant = "primary", onAdded }: { email: string; label: string; variant?: "primary" | "secondary"; onAdded?: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const unlock = unlockName();

  async function add(): Promise<void> {
    setMessage(null);
    const res = await addPasskey();
    if (res.status === "confirm") {
      const { error } = await sendCode(email);
      if (error) setMessage(authErrorMessage(error, "Couldn't send the code."));
      else setConfirming(true);
    } else if (res.status === "added") {
      setMessage(`${capitalized(unlock)} sign-in is set up on this device.`);
      onAdded?.();
    } else setMessage(res.message ?? `Could not add ${unlock}`);
  }

  return (
    <>
      <Button variant={variant} onClick={() => void add()}>{label}</Button>
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
      {confirming && (
        <Sheet label="Confirm it's you" title="Confirm it's you" onClose={() => setConfirming(false)}>
          <p className="mb-4 px-1 text-sm text-muted">
            It's been a while since you signed in. Enter the code we sent to <strong className="text-fg">{email}</strong> to set up {unlock}.
          </p>
          <CodeForm
            email={email}
            submitLabel="Continue"
            busyLabel="Checking…"
            auto
            onCode={async (code) => {
              const { error } = await signInWithCode(email, code);
              if (error) return codeErrorMessage(error);
              setConfirming(false);
              await add();
              return null;
            }}
          />
        </Sheet>
      )}
    </>
  );
}
