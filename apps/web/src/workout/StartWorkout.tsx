import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { wodFormatLine, type Exercise } from "@liftlog/shared";
import { db } from "../data/db";
import { dailyWod } from "../data/daily-wod";
import { useToday } from "../data/today";
import { CLASS_NAME, READY_CIRCUITS } from "../data/class-plan";
import { startWorkout } from "../data/workouts";
import { activityExercises, type Activity } from "../data/activities";
import { mainActivity, useTrainingProfile } from "../data/training-profile";
import { FlameIcon, LayersIcon, PlusIcon, RepeatIcon, RunIcon, SparklesIcon } from "../icons";
import { navigate } from "../router";
import { OwnRoutines, RoutineGroup } from "../routines/RoutineGroup";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { useRoutineList, type ListedRoutine } from "../routines/useRoutineList";
import { ReadySession } from "../session/ReadySession";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { ActivityIcon } from "./ActivityIcon";
import { ActivityPicker, ReadySheet } from "./StartActivity";

const Row = ({ icon, title, about, onClick, strong = false }: { icon: ReactNode; title: string; about: string; onClick: () => void; strong?: boolean }) => (
  <button onClick={onClick} className={`flex items-center gap-3 rounded-2xl px-4 py-4 text-left ${strong ? "bg-accent/15 active:bg-accent/25" : "bg-surface-2 active:bg-border"}`}>
    <span className="text-accent">{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="block font-semibold">{title}</span>
      <span className="block text-sm text-muted">{about}</span>
    </span>
  </button>
);

/** One button to start: nothing planned, one of your sessions or routines, or something ready-made. */
export function StartWorkout({ userId }: { userId: string }) {
  const routines = useRoutineList(userId);
  const [step, setStep] = useState<"choose" | "activity" | "made" | `ready:${string}` | ListedRoutine | null>(null);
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
  const wodRows = (strong: boolean) => (
    <>
      <Row strong={strong} icon={<FlameIcon />} title="Today's WOD" about={`${daily.name}, ${wodFormatLine(daily)}`} onClick={() => navigate("/wods")} />
      <Row strong={strong} icon={<LayersIcon />} title={CLASS_NAME} about="Warm-up, skill, strength, the WOD and a cool-down" onClick={() => setStep("ready:crossfit")} />
    </>
  );
  const tile = (label: string, about: string, icon: ReactNode, onClick: () => void) => (
    <button onClick={onClick} className="flex flex-col items-start rounded-2xl bg-surface-2 p-3.5 text-left active:bg-border">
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
          <div className="flex flex-col gap-4 pb-1">
            <div className="flex flex-col gap-2">
              {mine.map((a) => (
                <Row key={a.activity.slug} strong icon={<ActivityIcon activity={a.activity} />} title={a.activity.label} about="Straight to the clock" onClick={() => { setReady(a); setStep("activity"); }} />
              ))}
              {main === "crossfit" && wodRows(true)}
              <div className="grid grid-cols-2 gap-2">
                {tile("Empty workout", "Add things as you go", <PlusIcon />, () => void startWorkout(db, userId))}
                {tile("Cardio", "Run, ride, walk, swim or ski", <RunIcon />, () => setStep("activity"))}
              </div>
            </div>
            {routines && <OwnRoutines inSheet own={routines.own} onPick={setStep} />}
            {routines && <RoutineGroup inSheet title="From friends" routines={routines.shared} onPick={setStep} />}
            <Row icon={<SparklesIcon />} title="Ready-made" about={`Today's WOD, a ${CLASS_NAME} and circuits`} onClick={() => setStep("made")} />
            <button onClick={() => navigate("/sessions/new")} className="min-h-11 font-semibold text-accent">New routine or session</button>
          </div>
        </Sheet>
      )}
      {step === "made" && (
        <Sheet label="Ready-made" title="Ready-made" onClose={close}>
          <div className="flex flex-col gap-2 pb-1">
            {wodRows(false)}
            {READY_CIRCUITS.map((c) => <Row key={c.id} icon={<RepeatIcon size={22} />} title={c.name} about={`Circuit · ${c.about} · ${c.rounds} rounds of ${c.moves.length}`} onClick={() => setStep(`ready:${c.id}`)} />)}
          </div>
        </Sheet>
      )}
      {typeof step === "string" && step.startsWith("ready:") && <ReadySession what={step.slice(6)} userId={userId} onClose={close} />}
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
      {step && typeof step === "object" && (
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
