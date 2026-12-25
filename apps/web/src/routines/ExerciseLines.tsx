import { supersetPositions, type Exercise, type TrackingType, type Variant } from "@liftlog/shared";
import type { RoutineFull } from "../data/routines";
import type { NextStep } from "../data/progression";
import { ExerciseLine } from "./ExerciseLine";

/** A routine's exercises for one day in a single card, supersets marked along the edge. */
export function ExerciseLines({
  entries,
  variant,
  exerciseAt,
  trackingOf,
  onOpen,
  raised = false,
  steps,
}: {
  entries: RoutineFull["exercises"];
  variant: Variant;
  exerciseAt: (i: number) => Exercise | undefined;
  trackingOf: (exercise: Exercise | undefined) => TrackingType;
  onOpen?: (exerciseId: string) => void;
  /** On a sheet, where the card needs the lighter surface. */
  raised?: boolean;
  /** What to aim for next, by exercise id. */
  steps?: Map<string, NextStep>;
}) {
  const positions = supersetPositions(entries.map((e) => e.re.supersetGroup));
  return (
    <ul aria-label="Exercises" className={`flex flex-col divide-y divide-border overflow-hidden rounded-2xl ${raised ? "bg-surface-2" : "bg-surface"}`}>
      {entries.map((entry, i) => {
        const sp = positions[i]!;
        const exercise = exerciseAt(i);
        return (
          <li key={entry.re.id} className={sp.group ? "border-l-4 border-l-violet-500" : ""}>
            {sp.letter && sp.first && <p className="px-3 pt-2.5 text-xs font-semibold uppercase tracking-wide text-violet-400">Superset {sp.letter}</p>}
            <ExerciseLine step={steps?.get(entry.re.exerciseId)} entry={entry} variant={variant} exercise={exercise} tracking={trackingOf(exercise)} onOpen={onOpen && (() => onOpen(entry.re.exerciseId))} />
          </li>
        );
      })}
    </ul>
  );
}
