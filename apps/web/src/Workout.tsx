import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { authClient } from "./auth-client";
import { db } from "./data/db";
import { getActiveWorkout, recentWorkouts, startWorkout } from "./data/workouts";
import { Button, Card } from "./ui";
import { ActiveWorkout } from "./workout/ActiveWorkout";
import { formatElapsed } from "./workout/format";

export function Workout({ userId }: { userId: string }) {
  const active = useLiveQuery(() => getActiveWorkout(db, userId), [userId]);
  const recent = useLiveQuery(() => recentWorkouts(db, userId), [userId]);
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const needsPasskey = !passkeys.isPending && (passkeys.data?.length ?? 0) === 0;

  if (active === undefined) return null;
  if (active) return <ActiveWorkout workout={active} />;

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

      <Button onClick={() => startWorkout(db, userId)}>Start empty workout</Button>

      <section aria-label="Recent workouts" className="flex flex-col gap-2">
        <h2 className="mt-2 text-lg font-semibold">Recent</h2>
        {recent?.length === 0 && <p className="text-sm text-muted">No workouts yet. Your finished workouts show up here.</p>}
        {recent?.map(({ workout, exerciseCount, setCount, volumeKg }) => (
          <Card key={workout.id} className="!p-4">
            <p className="font-semibold">
              {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}
            </p>
            <p className="mt-1 text-sm text-muted">
              {formatElapsed(Date.parse(workout.finishedAt!) - Date.parse(workout.startedAt))} · {exerciseCount}{" "}
              {exerciseCount === 1 ? "exercise" : "exercises"} · {setCount} sets
              {volumeKg > 0 && ` · ${Math.round(volumeKg).toLocaleString()} kg`}
            </p>
          </Card>
        ))}
      </section>
    </main>
  );
}
