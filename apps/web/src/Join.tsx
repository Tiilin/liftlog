import type { Invitation } from "@liftlog/shared";
import { useEffect, useState, type ReactNode } from "react";
import { fetchInvitation, joinWithLink, joinWithPasskey } from "./data/account";
import { authClient } from "./auth-client";
import { apiErrorText } from "./data/api";
import { platform, unlockName } from "./device";
import { CircleCheckIcon, ShareIcon, SquarePlusIcon } from "./icons";
import { isInstalled, promptInstall, useCanInstall } from "./install";
import { Brand, Login } from "./Login";
import { UnlockIcon } from "./PasskeyOffer";
import { navigate } from "./router";
import { Button, Card } from "./ui";

/**
 * Where the button in an invitation email leads. The link was mailed to the address it is for, so it proves
 * the same thing as a code would, and the account can start with Face ID.
 */
export function Join({ token }: { token: string }) {
  const [invitation, setInvitation] = useState<Invitation | null | "loading" | "unreachable">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unlock = unlockName();

  useEffect(() => {
    fetchInvitation(token).then(setInvitation, () => setInvitation("unreachable"));
  }, [token]);

  if (invitation === "loading") return null;
  if (invitation === "unreachable") return <Login unreachable />;
  if (!invitation) return <Login notice="This invitation has already been used. If it was you, sign in below." />;
  const { email, inviterName } = invitation;

  async function join() {
    setBusy(true);
    setError(null);
    const res = await joinWithPasskey(token);
    setBusy(false);
    if (res.error) setError(`${unlock} wasn't set up. Try again, or start without it.`);
  }

  async function skip() {
    setBusy(true);
    setError(null);
    try {
      await joinWithLink(token);
    } catch (e) {
      setError(apiErrorText(e, "That didn't work. Try again.", "Can't reach Crosscut right now. Try again in a minute."));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10">
      <Brand line="Every week leaves a ring." />
      <Card className="flex flex-col gap-3">
            <span className="mx-auto text-accent"><UnlockIcon size={56} /></span>
            <h2 className="text-center text-lg font-semibold">{inviterName} invited you</h2>
            <p className="text-center text-sm text-muted">
              Your account is for <strong className="text-fg">{email}</strong>. Use {unlock} to create it. No password, no code.
            </p>
            <Button onClick={() => void join()} disabled={busy}>Start with {unlock}</Button>
            <Button variant="ghost" onClick={() => void skip()} disabled={busy}>Start without {unlock}</Button>
        {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
      </Card>
    </main>
  );
}

const Step = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <li className="flex items-center gap-4 text-left">
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent">{icon}</span>
    <span>{children}</span>
  </li>
);

/** The account is ready. On a phone, the last step is the Home Screen, where the same Face ID signs in (iOS keeps the browser's session out of it). */
export function Joined() {
  const canInstall = useCanInstall();
  const passkeys = authClient.useListPasskeys();
  const ios = platform() === "ios";
  const start = () => navigate("/", { replace: true });
  const nothingToAdd = isInstalled() || (!ios && !canInstall);
  useEffect(() => {
    if (nothingToAdd) start();
  }, [nothingToAdd]);
  if (nothingToAdd) return null;

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10 text-center">
      <span className="mx-auto text-accent"><CircleCheckIcon size={64} /></span>
      <div>
        <h1 className="text-2xl font-bold">You're in</h1>
        <p className="mt-2 text-muted">Put Crosscut on your Home Screen, and it opens like any other app.</p>
      </div>
      {ios ? (
        <Card>
          <ol className="flex flex-col gap-4">
            <Step icon={<ShareIcon />}>Tap <strong>Share</strong>. It may be behind the three dots.</Step>
            <Step icon={<SquarePlusIcon />}>Choose <strong>Add to Home Screen</strong>.</Step>
            <Step icon={<UnlockIcon size={24} />}>Open Crosscut from there and {passkeys.data?.length ? <>tap <strong>Sign in with {unlockName()}</strong></> : "enter the code from your invitation"}.</Step>
          </ol>
        </Card>
      ) : (
        <Button onClick={() => void promptInstall().then((r) => r === "accepted" && start())}>Install Crosscut</Button>
      )}
      <Button variant="ghost" onClick={start}>Not now, just start</Button>
    </main>
  );
}
