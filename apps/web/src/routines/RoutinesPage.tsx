import { useState } from "react";
import { ChevronLeft, ChevronRight, SparklesIcon } from "../icons";
import { navigate } from "../router";
import { TrainingLink } from "../training/WeekCards";
import { RoutineGroup } from "./RoutineGroup";
import { StartRoutineSheet } from "./StartRoutineSheet";
import { useRoutineList, type ListedRoutine } from "./useRoutineList";

/** Your routines and the ones friends share with you: start, edit or make a new one. */
export function RoutinesPage({ userId }: { userId: string }) {
  const routines = useRoutineList(userId);
  const [picked, setPicked] = useState<ListedRoutine | null>(null);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <header className="flex items-center gap-1">
        <button onClick={() => (history.length > 1 ? history.back() : navigate("/"))} data-back className="-ml-2 flex items-center text-accent" aria-label="Back">
          <ChevronLeft />
        </button>
        <h1 className="flex-1 text-2xl font-bold">Routines</h1>
        <button onClick={() => navigate("/routines/new")} className="text-sm font-semibold text-accent">+ New routine</button>
      </header>
      <TrainingLink userId={userId} about="Your week, with a session for every day" />
      <button onClick={() => navigate("/programs")} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-4 text-left active:bg-surface-2">
        <span className="text-accent"><SparklesIcon /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Find a program</span>
          <span className="block text-sm text-muted">Three questions, and a week of routines that fits</span>
        </span>
        <span className="shrink-0 text-muted"><ChevronRight /></span>
      </button>
      {routines?.own.length === 0 && (
        <p className="text-sm text-muted">Save your regular workouts as routines, with optional heavy and light days.</p>
      )}
      {routines && <RoutineGroup title="Your routines" routines={routines.own} onPick={setPicked} />}
      {routines && <RoutineGroup title="From friends" routines={routines.shared} onPick={setPicked} />}
      {picked && (
        <StartRoutineSheet
          full={picked.full}
          suggested={picked.suggested}
          sharedBy={picked.sharedBy}
          userId={userId}
          onClose={() => setPicked(null)}
          onStarted={() => navigate("/", { replace: true })}
          onEdit={() => navigate(`/routines/${picked.full.routine.id}`)}
        />
      )}
    </main>
  );
}
