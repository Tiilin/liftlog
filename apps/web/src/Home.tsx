import { useState } from "react";
import { authClient } from "./auth-client";
import { Button, Card } from "./ui";

export function Home({ email }: { email: string }) {
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const hasPasskey = (passkeys.data?.length ?? 0) > 0;

  async function addPasskey() {
    const res = await authClient.passkey.addPasskey({ name: "iPhone" });
    if (res?.error) setMessage(res.error.message ?? "Could not add Face ID");
    else setMessage("Face ID sign-in is set up.");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 py-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Liftlog</h1>
        <button className="text-sm text-muted" onClick={() => authClient.signOut()}>
          Sign out
        </button>
      </header>
      <p className="text-muted">Signed in as {email}</p>

      {!passkeys.isPending && !hasPasskey && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Use Face ID next time</h2>
          <p className="text-sm text-muted">Skip the email link and sign in with a passkey on this device.</p>
          <Button onClick={addPasskey}>Set up Face ID</Button>
        </Card>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}

      <Card>
        <h2 className="text-lg font-semibold">Exercise library</h2>
        <p className="mt-1 text-sm text-muted">Coming next.</p>
      </Card>
    </main>
  );
}
