import type { Exercise, TrackingType, Variant } from "@liftlog/shared";
import { plannedSets, type RoutineFull } from "../data/routines";
import { describeSets } from "../data/tracking";
import type { NextStep } from "../data/progression";
import { StepChip } from "../workout/NextStep";
import { ChevronRight } from "../icons";
import { ExerciseSummary } from "../library/ExerciseSummary";

/** An exercise in a routine, to read. Tappable with `onOpen`. */
export function ExerciseLine({ entry, variant, exercise, tracking, onOpen, step }: { step?: NextStep; entry: RoutineFull["exercises"][number]; variant: Variant; exercise: Exercise | undefined; tracking: TrackingType; onOpen?: () => void }) {
  const target = entry.targets[variant];
  // The step decides the weight, the plan the sets and reps.
  const sets = target ? plannedSets(target).map((s) => (step?.weightKg != null && s.setType !== "warmup" ? { ...s, weightKg: step.weightKg } : s)) : [];
  const body = (
    <ExerciseSummary
      exercise={exercise}
      parts={describeSets(sets, tracking)}
      note={entry.re.notes && <span className="mt-0.5 line-clamp-2 text-sm text-note">{entry.re.notes}</span>}
    >
      {step && <StepChip step={step} />}
      {onOpen && <ChevronRight />}
    </ExerciseSummary>
  );
  const row = "flex w-full items-center gap-3 px-3 py-3 text-left";
  return onOpen ? <button onClick={onOpen} className={`${row} active:bg-border`}>{body}</button> : <div className={row}>{body}</div>;
}
