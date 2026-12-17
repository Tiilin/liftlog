import { useState } from "react";
import { authClient } from "./auth-client";
import { db } from "./data/db";
import { getDefaultRest, REST_CHOICES, setDefaultRest } from "./data/rest";
import { setShowRpe, useShowRpe } from "./data/settings";
import { useLiveQuery } from "dexie-react-hooks";
import { formatDuration } from "./workout/format";
import { Button, Card } from "./ui";

export function Profile({ email }: { email: string }) {
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const hasPasskey = (passkeys.data?.length ?? 0) > 0;
  const showRpe = useShowRpe();
  const defaultRest = useLiveQuery(() => getDefaultRest(db), []);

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
      <Card className="flex items-center justify-between gap-4">
        <label htmlFor="default-rest" className="flex flex-col">
          <span className="font-semibold">Default rest timer</span>
          <span className="text-sm text-muted">Starts when you complete a set. Change per exercise under ⋯.</span>
        </label>
        <select
          id="default-rest"
          value={defaultRest ?? ""}
          onChange={(e) => setDefaultRest(db, Number(e.target.value))}
          className="rounded-lg bg-surface-2 px-3 py-2 text-base"
        >
          {REST_CHOICES.map((sec) => (
            <option key={sec} value={sec}>{sec === 0 ? "Off" : formatDuration(sec)}</option>
          ))}
        </select>
      </Card>
      <Button variant="secondary" onClick={() => authClient.signOut()}>Sign out</Button>
    </main>
  );
}
