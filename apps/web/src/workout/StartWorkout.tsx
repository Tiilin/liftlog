import type { Exercise } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import type { Activity } from "../data/activities";
import { db } from "../data/db";
import { startWorkout } from "../data/workouts";
import { ClipboardIcon, LayersIcon, PlusIcon, RunIcon } from "../icons";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { ActivityPicker, ReadySheet } from "./StartActivity";

/** One button to start, and four ways to go. What there is to pick from is on the pages behind them. */
export function StartWorkout({ userId }: { userId: string }) {
  const [step, setStep] = useState<"choose" | "activity" | null>(null);
  const [ready, setReady] = useState<{ activity: Activity; exercise: Exercise } | null>(null);
  const close = () => setStep(null);
  const tile = (label: string, about: string, icon: ReactNode, onClick: () => void) => (
    <button onClick={onClick} className="flex min-h-36 flex-col items-start rounded-2xl bg-surface-2 p-3.5 text-left active:bg-border">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">{icon}</span>
      <span className="mt-2.5 font-semibold">{label}</span>
      <span className="text-sm leading-snug text-muted">{about}</span>
    </button>
  );
  return (
    <>
      <Button onClick={() => setStep("choose")}>Start workout</Button>
      {step === "choose" && (
        <Sheet label="Start workout" title="Start workout" onClose={close}>
          <div className="grid grid-cols-2 gap-2 pb-1">
            {tile("Empty workout", "Add things as you go", <PlusIcon />, () => void startWorkout(db, userId))}
            {tile("Cardio", "Run, ride, walk, swim or ski", <RunIcon />, () => setStep("activity"))}
            {tile("Routines", "One kind, such as strength or a circuit", <ClipboardIcon />, () => navigate("/routines"))}
            {tile("Sessions", "Several routines in a row", <LayersIcon size={22} />, () => navigate("/sessions"))}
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
    </>
  );
}
