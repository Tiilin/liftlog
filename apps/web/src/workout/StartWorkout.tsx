import { useState } from "react";
import { db } from "../data/db";
import { startWorkout } from "../data/workouts";
import { ChevronRight, DumbbellIcon } from "../icons";
import { navigate } from "../router";
import { StartRoutineSheet } from "../routines/StartRoutineSheet";
import { useRoutineList, type ListedRoutine } from "../routines/useRoutineList";
import { VariantBadge } from "../routines/VariantBadge";
import { Sheet } from "../sheet";
import { Button } from "../ui";

/** One button to start: an empty workout, one of your routines, or one a friend shares with you. */
export function StartWorkout({ userId }: { userId: string }) {
  const routines = useRoutineList(userId);
  const [step, setStep] = useState<"choose" | ListedRoutine | null>(null);
  const close = () => setStep(null);

  return (
    <>
      <Button onClick={() => setStep("choose")}>Start workout</Button>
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
            {routines && routines.own.length === 0 && (
              <p className="px-1 text-sm text-muted">
                Do the same workout often?{" "}
                <button onClick={() => navigate("/routines/new")} className="font-semibold text-accent">Create a routine</button>
              </p>
            )}
            {routines && <Group title="Your routines" routines={routines.own} onPick={setStep} />}
            {routines && <Group title="From friends" routines={routines.shared} onPick={setStep} />}
          </div>
        </Sheet>
      )}
      {step && step !== "choose" && (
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

function Group({ title, routines, onPick }: { title: string; routines: ListedRoutine[]; onPick: (r: ListedRoutine) => void }) {
  if (!routines.length) return null;
  return (
    <section aria-label={title}>
      <h3 className="mb-1.5 px-1 text-sm font-semibold text-muted">{title}</h3>
      <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {routines.map((r) => (
          <button
            key={r.full.routine.id}
            onClick={() => onPick(r)}
            aria-label={`${r.full.routine.name}${r.full.routine.variantsEnabled ? `, suggested ${r.suggested}` : ""}${r.sharedBy ? `, shared by ${r.sharedBy}` : ""}`}
            className="flex items-center gap-3 px-4 py-3 text-left active:bg-border"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate font-semibold">{r.full.routine.name}</span>
                {r.full.routine.variantsEnabled && <VariantBadge variant={r.suggested} />}
              </span>
              <span className="block truncate text-sm text-muted">{r.preview || "No exercises"}</span>
              {r.sharedBy && <span className="block text-xs font-semibold text-accent">Shared by {r.sharedBy}</span>}
            </span>
            <span className="shrink-0 text-muted"><ChevronRight /></span>
          </button>
        ))}
      </div>
    </section>
  );
}
