import { formatElapsed, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { activityPlan, clearClock, clockMs, pauseClock, resumeClock, saveActivity, workoutActivity, type ActivityClock, type ActivityResult } from "../data/activities";
import { db } from "../data/db";
import { finishPageFacts } from "../data/finish-page";
import { dismissFinishSummary, saveFinishSummary, workoutRewards } from "../data/rewards";
import { useRewards, useWeeklyGoal } from "../data/settings";
import { requestSync } from "../data/sync";
import { discardWorkout } from "../data/workouts";
import { confirmDialog } from "../dialog";
import { Button } from "../ui";
import { ActivityIcon } from "./ActivityIcon";
import { PlanSteps } from "./StartActivity";
import { ActivityResultSheet } from "./ActivityResultSheet";

/** A run or ride in progress: just the clock. The distance is entered after Stop. */
export function ActiveActivity({ workout, clock }: { workout: Workout; clock: ActivityClock }) {
  const logged = useLiveQuery(() => workoutActivity(db, workout.id), [workout.id]);
  const plan = useLiveQuery(() => activityPlan.get(db), []);
  const rewardsOn = useRewards();
  const weeklyGoal = useWeeklyGoal();
  const running = clock.runningSince !== null;
  const [now, setNow] = useState(() => Date.now());
  const [stopped, setStopped] = useState<number | null>(null);

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [running]);

  if (!logged) return null;
  const { activity } = logged;

  async function stop() {
    const at = Date.now();
    await pauseClock(db, clock, at);
    setStopped(Math.max(1, Math.round(clockMs(clock, at) / 1000)));
  }

  async function keepGoing() {
    setStopped(null);
    await resumeClock(db, { ...clock, runningSince: null });
  }

  async function save(r: ActivityResult) {
    // Saved first so the achievement popup waits for the finish page, which shows them itself.
    if (rewardsOn) await saveFinishSummary(db, { beat: [], prs: [], workoutId: workout.id, ready: false });
    await saveActivity(db, workout, logged!, r);
    // The set must be filled in before it can be compared with last time. The history it is compared with leaves out this workout.
    const rewards = rewardsOn ? await workoutRewards(db, workout) : null;
    const named = rewards && { ...rewards, beat: rewards.beat.map((x) => ({ exercise: activity.label, label: `${x.label} vs last time` })) };
    const page = named && (await finishPageFacts(db, workout.id, named, weeklyGoal).catch(() => null));
    if (page) await saveFinishSummary(db, page);
    else await dismissFinishSummary(db);
    await clearClock(db);
    requestSync();
  }

  async function discard() {
    if (!(await confirmDialog({ title: `Discard this ${activity.label.toLowerCase()}?`, message: "The time will be removed.", confirmLabel: "Discard", destructive: true }))) return;
    await clearClock(db);
    await discardWorkout(db, workout.id);
    requestSync();
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top))] max-w-md flex-col px-4 pb-32 pt-6">
      <h1 className="flex items-center justify-center gap-2 text-lg font-bold">
        <span className="text-accent"><ActivityIcon activity={activity} /></span>
        {plan?.workoutId === workout.id ? plan.name : activity.label}
      </h1>
      <div className="flex flex-1 flex-col items-center justify-center py-10">
        <p role="timer" aria-label="Elapsed time" className={`text-7xl font-bold tabular-nums tracking-tight ${running ? "" : "text-muted"}`}>
          {formatElapsed(clockMs(clock, Math.max(now, clock.runningSince ?? 0)))}
        </p>
        <p role="status" className="mt-3 text-sm text-muted">
          {running ? `Started ${new Date(workout.startedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` : "Paused"}
        </p>
        {plan?.workoutId === workout.id && <PlanSteps steps={plan.steps} className="mt-8 bg-surface" />}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => void (running ? pauseClock(db, clock) : resumeClock(db, clock))}>{running ? "Pause" : "Resume"}</Button>
        <Button onClick={() => void stop()}>Stop</Button>
      </div>
      <Button variant="ghost" onClick={() => void discard()} className="mt-1 text-danger">Discard</Button>
      {stopped !== null && (
        <ActivityResultSheet
          activity={activity}
          title={`${activity.label} done`}
          initial={{ distanceM: null, durationSeconds: stopped, notes: null }}
          onSave={save}
          onClose={() => void keepGoing()}
          closeLabel="Keep going"
        />
      )}
    </main>
  );
}
