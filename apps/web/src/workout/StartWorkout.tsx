import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { wodFormatLine, type Exercise } from "@liftlog/shared";
import { db } from "../data/db";
import { dailyWod } from "../data/daily-wod";
import { useToday } from "../data/today";
import { startWorkout } from "../data/workouts";
import { activityExercises, type Activity } from "../data/activities";
import { mainActivity, useTrainingProfile } from "../data/training-profile";
import { DumbbellIcon, FlameIcon, LayersIcon, RunIcon } from "../icons";
import { navigate } from "../router";
import { RoutineGroup } from "../routines/RoutineGroup";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { useRoutineList, type ListedRoutine } from "../routines/useRoutineList";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { ActivityIcon } from "./ActivityIcon";
import { ActivityPicker, ReadySheet } from "./StartActivity";

/** One button to start: an empty workout, an activity against the clock, one of your routines, or one a friend shares with you. */
export function StartWorkout({ userId }: { userId: string }) {
  const routines = useRoutineList(userId);
  const [step, setStep] = useState<"choose" | "activity" | ListedRoutine | null>(null);
  const [ready, setReady] = useState<{ activity: Activity; exercise: Exercise } | null>(null);
  const today = useToday();
  const daily = dailyWod(today);
  const close = () => setStep(null);

  /** What your main kind of training starts with comes first. */
  const profile = useTrainingProfile(userId);
  const main = profile?.sports[0];
  const sport = mainActivity(profile, Number(today.slice(5, 7)) - 1);
  const found = useLiveQuery(() => (sport ? activityExercises(db) : []), [sport]);
  const mine = sport ? (found ?? []).filter((a) => a.activity === sport) : [];
  const order = main === "crossfit" ? (["session", "wod", "empty", "activity"] as const) : sport ? (["activity", "empty", "session", "wod"] as const) : (["empty", "session", "activity", "wod"] as const);
  const starts = {
    empty: (
            <button key="empty" onClick={() => void startWorkout(db, userId)} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><DumbbellIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Empty workout</span>
                <span className="block text-sm text-muted">Add exercises as you go</span>
              </span>
            </button>
    ),
    session: (
            <button key="session" onClick={() => navigate("/sessions/new")} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><LayersIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Session with parts</span>
                <span className="block text-sm text-muted">A CrossFit class, a circuit or your own mix</span>
              </span>
            </button>
    ),
    activity: (
            <button key="activity" onClick={() => setStep("activity")} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><RunIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Activity</span>
                <span className="block text-sm text-muted">Run, ride, walk, swim or ski on the clock</span>
              </span>
            </button>
    ),
    wod: (
            <button key="wod" onClick={() => navigate("/wods")} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><FlameIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">WOD</span>
                <span className="block text-sm text-muted">Today: {daily.name}, {wodFormatLine(daily)}</span>
              </span>
            </button>
    ),
  };
  const startRows = (
    <div className="flex flex-col gap-2">
      {mine.map((a) => (
        <button key={a.activity.slug} onClick={() => { setReady(a); setStep("activity"); }} className="flex items-center gap-3 rounded-2xl bg-accent/15 px-4 py-4 text-left active:bg-accent/25">
          <span className="text-accent"><ActivityIcon activity={a.activity} /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{a.activity.label}</span>
            <span className="block text-sm text-muted">Straight to the clock</span>
          </span>
        </button>
      ))}
      {order.map((k) => starts[k])}
    </div>
  );
  const routineRows = (
    <>
            {routines && routines.own.length === 0 && (
              <p className="px-1 text-sm text-muted">
                Do the same workout often?{" "}
                <button onClick={() => navigate("/routines/new")} className="font-semibold text-accent">Create a routine</button>
              </p>
            )}
            {routines && <RoutineGroup inSheet title="Your routines" routines={routines.own} onPick={setStep} />}
            {routines && <RoutineGroup inSheet title="From friends" routines={routines.shared} onPick={setStep} />}
    </>
  );

  return (
    <>
      <Button onClick={() => setStep("choose")}>Start workout</Button>
      {step === "choose" && (
        <Sheet label="Start workout" title="Start workout" onClose={close}>
          <div className="flex flex-col gap-4 pb-1">
            {main !== "strength" && main !== "yoga" && main !== "calisthenics" ? <>{startRows}{routineRows}</> : <>{routineRows}{startRows}</>}
          </div>
        </Sheet>
      )}
      {step === "activity" && !ready && <ActivityPicker userId={userId} onPick={(activity, exercise) => setReady({ activity, exercise })} onClose={close} />}
      {ready && (
        <ReadySheet
          {...ready}
          userId={userId}
          onClose={() => {
            setReady(null);
            close();
          }}
        />
      )}
      {step && step !== "choose" && step !== "activity" && (
        <StartRoutineSheet
          full={step.full}
          suggested={step.suggested}
          sharedBy={step.sharedBy}
          userId={userId}
          onClose={close}
          onEdit={() => {
            close();
            navigate(`/routines/${step.full.routine.id}`);
          }}
        />
      )}
    </>
  );
}
