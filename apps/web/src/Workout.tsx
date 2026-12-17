import { useState } from "react";
import { authClient } from "./auth-client";
import { navigate } from "./router";
import { Button, Card } from "./ui";

export function Workout() {
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const needsPasskey = !passkeys.isPending && (passkeys.data?.length ?? 0) === 0;

  async function addPasskey() {
    const res = await authClient.passkey.addPasskey({ name: "iPhone" });
    setMessage(res?.error ? (res.error.message ?? "Could not add Face ID") : "Face ID sign-in is set up.");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <h1 className="text-2xl font-bold">Workout</h1>
      {needsPasskey && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Use Face ID next time</h2>
          <p className="text-sm text-muted">Skip the email link and sign in with a passkey on this device.</p>
          <Button onClick={addPasskey}>Set up Face ID</Button>
        </Card>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Workout logging</h2>
        <p className="text-sm text-muted">Coming next. Meanwhile, browse the exercise library.</p>
        <Button variant="secondary" onClick={() => navigate("/exercises")}>Browse exercises</Button>
      </Card>
    </main>
  );
}
