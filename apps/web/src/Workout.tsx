import { useLiveQuery } from "dexie-react-hooks";
import { authClient } from "./auth-client";
import { db } from "./data/db";
import { getActivityClock } from "./data/activities";
import { getActiveWorkout, recentWorkouts } from "./data/workouts";
import { unlockName } from "./device";
import { PasskeySetup } from "./PasskeySetup";
import { Card } from "./ui";
import { ActiveWorkout } from "./workout/ActiveWorkout";
import { ActiveActivity } from "./workout/ActiveActivity";
import { ActiveWod } from "./wod/ActiveWod";
import { SessionWorkout } from "./session/SessionWorkout";
import { FinishPage } from "./workout/FinishPage";
import { WorkoutCard } from "./history/WorkoutCard";
import { StartWorkout } from "./workout/StartWorkout";
import { ClipboardIcon, LayersIcon, SearchIcon } from "./icons";
import { GarminCard } from "./garmin/GarminCard";
import { NextSession, PlanOffer } from "./training/WeekCards";
import { navigate } from "./router";
import { WhatsNewSheet } from "./WhatsNew";

export function Workout({ userId, email }: { userId: string; email: string }) {
  const active = useLiveQuery(() => getActiveWorkout(db, userId), [userId]);
  const clock = useLiveQuery(() => getActivityClock(db), []);
  const recent = useLiveQuery(() => recentWorkouts(db, userId, 3), [userId]);
  const passkeys = authClient.useListPasskeys();
  const unlock = unlockName();
  const needsPasskey = !passkeys.isPending && !passkeys.error && (passkeys.data?.length ?? 0) === 0;

  if (active === undefined || clock === undefined) return null;
  if (active && clock?.workoutId === active.id) return <ActiveActivity workout={active} clock={clock} />;
  if (active?.session) return <SessionWorkout workout={active} session={active.session} />;
  if (active?.wod) return <ActiveWod workout={active} wod={active.wod} />;
  if (active) return <ActiveWorkout workout={active} />;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <h1 className="text-2xl font-bold">Workout</h1>
      <FinishPage userId={userId} />
      <WhatsNewSheet />
      {needsPasskey && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Use {unlock} next time</h2>
          <p className="text-sm text-muted">Skip the email code and sign in with a passkey on this device.</p>
          <PasskeySetup email={email} label={`Set up ${unlock}`} />
        </Card>
      )}

      <GarminCard userId={userId} />

      <NextSession userId={userId} />

      <StartWorkout userId={userId} />

      <PlanOffer userId={userId} />

      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "Routines", icon: <ClipboardIcon />, to: "/routines" },
          { label: "Sessions", icon: <LayersIcon />, to: "/sessions" },
          { label: "Exercises", icon: <SearchIcon size={24} />, to: "/exercises" },
        ].map((t) => (
          <button key={t.to} onClick={() => navigate(t.to)} className="flex flex-col items-center gap-2 rounded-2xl bg-surface px-2 py-3.5 font-semibold active:bg-surface-2">
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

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
