import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { authClient } from "./auth-client";
import { db } from "./data/db";
import { getActiveWorkout, recentWorkouts, startWorkout } from "./data/workouts";
import { capitalized, deviceName, unlockName } from "./device";
import { Button, Card } from "./ui";
import { ActiveWorkout } from "./workout/ActiveWorkout";
import { FinishPage } from "./workout/FinishPage";
import { WorkoutCard } from "./history/WorkoutCard";
import { RoutinesSection } from "./routines/RoutinesSection";
import { SearchIcon } from "./icons";
import { focusSearchOnOpen } from "./library/focus-search";
import { navigate } from "./router";

export function Workout({ userId }: { userId: string }) {
  const active = useLiveQuery(() => getActiveWorkout(db, userId), [userId]);
  const recent = useLiveQuery(() => recentWorkouts(db, userId, 3), [userId]);
  const passkeys = authClient.useListPasskeys();
  const [message, setMessage] = useState<string | null>(null);
  const unlock = unlockName();
  const needsPasskey = !passkeys.isPending && !passkeys.error && (passkeys.data?.length ?? 0) === 0;

  if (active === undefined) return null;
  if (active) return <ActiveWorkout workout={active} />;

  async function addPasskey() {
    const res = await authClient.passkey.addPasskey({ name: deviceName() });
    setMessage(res?.error ? (res.error.message ?? `Could not add ${unlock}`) : `${capitalized(unlock)} sign-in is set up.`);
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <h1 className="text-2xl font-bold">Workout</h1>
      <FinishPage userId={userId} />
      {needsPasskey && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Use {unlock} next time</h2>
          <p className="text-sm text-muted">Skip the email link and sign in with a passkey on this device.</p>
          <Button onClick={addPasskey}>Set up {unlock}</Button>
        </Card>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}

      <Button onClick={() => startWorkout(db, userId)}>Start empty workout</Button>

      <button
        onClick={() => {
          focusSearchOnOpen();
          navigate("/exercises");
        }}
        className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-3 text-left text-muted active:bg-border"
      >
        <SearchIcon />
        Search exercises
      </button>

      <RoutinesSection userId={userId} />

      <section aria-label="Recent workouts" className="flex flex-col gap-2">
        <h2 className="mt-2 text-lg font-semibold">Recent</h2>
        {recent?.length === 0 && <p className="text-sm text-muted">No workouts yet. Your finished workouts show up here.</p>}
        {recent?.map((summary) => <WorkoutCard key={summary.workout.id} summary={summary} />)}
        {recent && recent.length > 0 && (
          <button onClick={() => navigate("/history")} className="py-2 text-sm font-semibold text-accent">See all workouts</button>
        )}
      </section>
    </main>
  );
}
