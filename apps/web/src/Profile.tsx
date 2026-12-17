import { useState } from "react";
import { authClient } from "./auth-client";
import { Button, Card } from "./ui";

export function Profile({ email }: { email: string }) {
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const hasPasskey = (passkeys.data?.length ?? 0) > 0;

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
      <Button variant="secondary" onClick={() => authClient.signOut()}>Sign out</Button>
    </main>
  );
}
