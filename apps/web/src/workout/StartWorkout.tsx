import { useState } from "react";
import { wodFormatLine, type Exercise } from "@liftlog/shared";
import { db } from "../data/db";
import { dailyWod } from "../data/daily-wod";
import { useToday } from "../data/today";
import { startWorkout } from "../data/workouts";
import type { Activity } from "../data/activities";
import { DumbbellIcon, FlameIcon, RunIcon } from "../icons";
import { navigate } from "../router";
import { RoutineGroup } from "../routines/RoutineGroup";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { useRoutineList, type ListedRoutine } from "../routines/useRoutineList";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { NextUp, useNextUp } from "./NextUp";
import { ActivityPicker, ReadySheet } from "./StartActivity";

/** The routine that is next, or else one button to start. Everything there is to start: an empty workout, an activity against the clock, one of your routines, or one a friend shares with you. */
export function StartWorkout({ userId }: { userId: string }) {
  const routines = useRoutineList(userId);
  const next = useNextUp(routines);
  const [step, setStep] = useState<"choose" | "activity" | ListedRoutine | null>(null);
  const [ready, setReady] = useState<{ activity: Activity; exercise: Exercise } | null>(null);
  const daily = dailyWod(useToday());
  const close = () => setStep(null);

  return (
    <>
      {next === null && <Button onClick={() => setStep("choose")}>Start workout</Button>}
      {next && <NextUp next={next} userId={userId} onOpen={() => setStep(next)} onOther={() => setStep("choose")} />}
      {step === "choose" && (
        <Sheet label="Start workout" title="Start workout" onClose={close}>
          <div className="flex flex-col gap-4 pb-1">
            <button onClick={() => void startWorkout(db, userId)} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><DumbbellIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Empty workout</span>
                <span className="block text-sm text-muted">Add exercises as you go</span>
              </span>
            </button>
            <button onClick={() => setStep("activity")} className="-mt-2 flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><RunIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Activity</span>
                <span className="block text-sm text-muted">Run, ride, walk or swim against the clock</span>
              </span>
            </button>
            <button onClick={() => navigate("/wods")} className="-mt-2 flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left active:bg-border">
              <span className="text-accent"><FlameIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">WOD</span>
                <span className="block text-sm text-muted">Today: {daily.name}, {wodFormatLine(daily)}</span>
              </span>
            </button>
            {routines && routines.own.length === 0 && (
              <p className="px-1 text-sm text-muted">
                Do the same workout often?{" "}
                <button onClick={() => navigate("/routines/new")} className="font-semibold text-accent">Create a routine</button>
              </p>
            )}
            {routines && <RoutineGroup inSheet title="Your routines" routines={routines.own} onPick={setStep} />}
            {routines && <RoutineGroup inSheet title="From friends" routines={routines.shared} onPick={setStep} />}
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
