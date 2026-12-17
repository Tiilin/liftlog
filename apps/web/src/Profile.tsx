import { useState } from "react";
import { authClient } from "./auth-client";
import { setShowRpe, useShowRpe } from "./data/settings";
import { Button, Card } from "./ui";

export function Profile({ email }: { email: string }) {
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const hasPasskey = (passkeys.data?.length ?? 0) > 0;
  const showRpe = useShowRpe();

  async function addPasskey() {
    const res = await authClient.passkey.addPasskey({ name: "iPhone" });
    if (res?.error) setMessage(res.error.message ?? "Could not add Face ID");
    else setMessage("Face ID sign-in is set up.");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <h1 className="text-2xl font-bold">Profile</h1>
      <Card>
        <p className="text-sm text-muted">Signed in as</p>
        <p className="font-medium">{email}</p>
      </Card>
      {!passkeys.isPending && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Face ID</h2>
          {hasPasskey ? (
            <p className="text-sm text-muted">Face ID sign-in is set up on this account.</p>
          ) : (
            <>
              <p className="text-sm text-muted">Skip the email link and sign in with a passkey.</p>
              <Button onClick={addPasskey}>Set up Face ID</Button>
            </>
          )}
          {message && <p role="status" className="text-sm text-muted">{message}</p>}
        </Card>
      )}
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="rpe" className="flex flex-col">
          <span className="font-semibold">Track RPE</span>
          <span className="text-sm text-muted">Rate how hard each set felt (1–10). Optional.</span>
        </label>
        <input
          id="rpe"
          type="checkbox"
          role="switch"
          checked={showRpe}
          onChange={(e) => setShowRpe(e.target.checked)}
          className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-surface-2 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:transition checked:bg-emerald-500 checked:before:translate-x-[1.375rem]"
        />
      </Card>
      <Button variant="secondary" onClick={() => authClient.signOut()}>Sign out</Button>
    </main>
  );
}
