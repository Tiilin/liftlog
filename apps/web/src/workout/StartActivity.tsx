import { formatElapsed, type Exercise, type WorkoutSet } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import type { ReactNode } from "react";
import { activityExercises, activityPlan, formatDistance, formatRate, inMetres, lastResult, startActivity, type Activity } from "../data/activities";
import { db } from "../data/db";
import { getActiveWorkout } from "../data/workouts";
import { ChevronRight } from "../icons";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { ActivityIcon } from "./ActivityIcon";

const describe = (activity: Activity, s: WorkoutSet) =>
  [s.distanceM && formatDistance(activity, s.distanceM), s.durationSeconds && formatElapsed(s.durationSeconds * 1000), formatRate(activity, s.distanceM, s.durationSeconds)].filter(Boolean).join(" · ");

/** Run, trail run, mountain bike, ride, walk or swim, each with last time's result. */
export function ActivityPicker({ userId, onPick, onClose }: { userId: string; onPick: (activity: Activity, exercise: Exercise) => void; onClose: () => void }) {
  const rows = useLiveQuery(async () => {
    const found = await activityExercises(db);
    return Promise.all(found.map(async (a) => ({ ...a, last: await lastResult(db, userId, a.exercise.id) })));
  }, [userId]);
  return (
    <Sheet label="Start activity" title="Start activity" onClose={onClose}>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {rows?.map(({ activity, exercise, last }) => (
          <li key={activity.slug}>
            <button onClick={() => onPick(activity, exercise)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-border">
              <span className="text-accent"><ActivityIcon activity={activity} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{activity.label}</span>
                {last && <span className="block text-sm tabular-nums text-muted">Last: {describe(activity, last)}</span>}
              </span>
              <span className="text-muted"><ChevronRight /></span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** The clock starts on a tap of its own, so there is time to tie shoes or start a watch first. */
export function ReadySheet({ activity, exercise, userId, onClose, onStarted, plan, extra }: { activity: Activity; exercise: Exercise; userId: string; onClose: () => void; onStarted?: () => void; plan?: { name: string; about: string; steps: { amount: string; text: string }[] }; extra?: ReactNode }) {
  async function start() {
    await startActivity(db, userId, exercise.id);
    const workout = await getActiveWorkout(db, userId);
    if (plan && workout) await activityPlan.set({ workoutId: workout.id, name: plan.name, steps: plan.steps });
    onStarted?.();
  }
  return (
    <Sheet label={`Start ${activity.label.toLowerCase()}`} onClose={onClose}>
      <div className="flex flex-col items-center px-1 pb-1 pt-2 text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-surface-2 text-accent"><ActivityIcon activity={activity} size={40} /></span>
        <h2 className="mt-3 text-2xl font-bold">{plan?.name ?? activity.label}</h2>
        {plan && <p className="mt-1 text-muted">{plan.about}</p>}
        {extra}
        {plan && <PlanSteps steps={plan.steps} className="my-4 bg-surface-2" />}
        <p className="mt-1 text-sm text-muted">{inMetres(activity) ? "Leave the phone on land, the clock keeps going. Afterwards you enter the distance and can correct the time." : "The clock keeps going when the phone is locked. You enter the distance afterwards."}</p>
        <Button className="mt-5" onClick={() => void start()}>Start clock</Button>
        <button onClick={onClose} className="mt-1 w-full py-3 font-semibold text-accent">Cancel</button>
      </div>
    </Sheet>
  );
}

/** The parts of a planned run, ride, swim or ski. */
export function PlanSteps({ steps, className = "" }: { steps: readonly { amount: string; text: string }[]; className?: string }) {
  return (
    <ol className={`w-full divide-y divide-border overflow-hidden rounded-2xl text-left ${className}`}>
      {steps.map((s, i) => (
        <li key={i} className="flex items-baseline gap-3 px-4 py-3">
          <span className="w-20 shrink-0 font-bold tabular-nums">{s.amount}</span>
          <span className="min-w-0 flex-1">{s.text}</span>
        </li>
      ))}
    </ol>
  );
}
