import { useEffect, useState } from "react";
import { authClient } from "./auth-client";
import { addPasskey, forgetPasskeyOffer } from "./data/account";
import { capitalized, platform, unlockName } from "./device";
import { FaceIdIcon, FingerprintIcon } from "./icons";
import { Button } from "./ui";

export const UnlockIcon = ({ size }: { size: number }) => (platform() === "android" ? <FingerprintIcon size={size} strokeWidth={1.5} /> : <FaceIdIcon size={size} strokeWidth={1.5} />);

/** Shown once, right after signing in with a code, while the server still lets a passkey be added without another one. */
export function PasskeyOffer({ onDone }: { onDone: () => void }) {
  const passkeys = authClient.useListPasskeys();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unlock = unlockName();
  const done = () => {
    forgetPasskeyOffer();
    onDone();
  };

  // Nothing to offer when it can't be asked right now; the Workout page has a card for later.
  const failed = !!passkeys.error;
  useEffect(() => {
    if (failed) done();
  });
  if (passkeys.isPending || failed) return null;

  async function setUp() {
    setBusy(true);
    setError(null);
    const res = await addPasskey();
    setBusy(false);
    if (res.status === "added") done();
    else setError(`${capitalized(unlock)} wasn't set up. Try again, or do it later in Settings.`);
  }

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10 text-center">
      <span className="mx-auto text-accent"><UnlockIcon size={72} /></span>
      <div>
        <h1 className="text-2xl font-bold">Use {unlock} from now on</h1>
        <p className="mt-2 text-muted">{passkeys.data?.length ? `Set it up on this phone too, and skip the code next time.` : "One tap, and you never need a code from your email on this phone again."}</p>
      </div>
      <div className="flex flex-col gap-2">
        <Button onClick={() => void setUp()} disabled={busy}>Set up {unlock}</Button>
        <Button variant="ghost" onClick={done}>Not now</Button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </main>
  );
}
