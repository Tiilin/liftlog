import { useEffect, useState } from "react";
import { authClient } from "./auth-client";
import { db } from "./data/db";
import { syncExercises } from "./data/sync-exercises";
import { HistoryTab } from "./history/HistoryTab";
import { WorkoutDetail } from "./history/WorkoutDetail";
import { ExerciseDetail } from "./library/ExerciseDetail";
import { Library } from "./library/Library";
import { Login } from "./Login";
import { Profile } from "./Profile";
import { RoutineEditor } from "./routines/RoutineEditor";
import { usePath } from "./router";
import { TabBar } from "./TabBar";
import { Workout } from "./Workout";
import { RestTimerBar } from "./workout/RestTimerBar";

export function App() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return <div className="flex h-full items-center justify-center text-muted">Loading…</div>;
  return data ? <SignedIn userId={data.user.id} email={data.user.email} /> : <Login />;
}

function SignedIn({ userId, email }: { userId: string; email: string }) {
  const path = usePath();
  const [syncing, setSyncing] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = () => {
      setSyncing(true);
      syncExercises(db)
        .then(() => !cancelled && setSyncError(null))
        .catch((e: unknown) => !cancelled && setSyncError(e instanceof Error ? e.message : String(e)))
        .finally(() => !cancelled && setSyncing(false));
    };
    run();
    // Retry when the phone comes back online (no polling).
    window.addEventListener("online", run);
    return () => {
      cancelled = true;
      window.removeEventListener("online", run);
    };
  }, []);

  const detail = path.match(/^\/exercises\/([0-9a-f-]{36})$/)?.[1];
  const workoutId = path.match(/^\/workouts\/([0-9a-f-]{36})$/)?.[1];
  const routineMatch = path.match(/^\/routines\/(new|[0-9a-f-]{36})$/)?.[1];

  return (
    <>
      {detail ? (
        <ExerciseDetail id={detail} userId={userId} />
      ) : routineMatch ? (
        <RoutineEditor id={routineMatch === "new" ? null : routineMatch} userId={userId} />
      ) : workoutId ? (
        <WorkoutDetail id={workoutId} />
      ) : path.startsWith("/history") ? (
        <HistoryTab userId={userId} />
      ) : path.startsWith("/exercises") ? (
        <Library syncing={syncing} syncError={syncError} />
      ) : path.startsWith("/profile") ? (
        <Profile email={email} />
      ) : (
        <Workout userId={userId} />
      )}
      <RestTimerBar />
      <TabBar path={path} />
    </>
  );
}
