import type { Exercise, Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { exercisesForVariant, type RoutineFull } from "../data/routines";
import { effectiveTracking, formatTarget, useTrackingOverrides } from "../data/tracking";
import { ExerciseThumb } from "../library/ExerciseImage";

/** A friend's routine, read-only: its exercises with targets, by heavy and light day when it has both. */
export function RoutineExercises({ full, userId, extra = [], inSheet = false }: { full: RoutineFull; userId: string; /** Exercises that may not be on this device yet: the friend's own. */ extra?: Exercise[]; inSheet?: boolean }) {
  const { routine } = full;
  const [view, setView] = useState<Variant>("heavy");
  const exercises = routine.variantsEnabled ? exercisesForVariant(full, view) : full.exercises;
  const local = useLiveQuery(() => db.exercises.bulkGet(exercises.map((e) => e.re.exerciseId)), [full, view]);
  const overrides = useTrackingOverrides(db, userId);

  return (
    <>
      {routine.variantsEnabled && (
        <div role="radiogroup" aria-label="Day" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
          {(["heavy", "light"] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} className={`rounded-lg py-2 font-semibold ${view === v ? "bg-surface text-fg" : "text-muted"}`}>
              {v === "heavy" ? "Heavy day" : "Light day"}
            </button>
          ))}
        </div>
      )}

      <ul aria-label="Exercises" className="flex flex-col gap-2">
        {exercises.map((e, i) => {
          const exercise = local?.[i] ?? extra.find((x) => x.id === e.re.exerciseId);
          const t = e.targets[routine.variantsEnabled ? view : "heavy"];
          const target = t
            ? formatTarget(
                { sets: t.targetSets, reps: t.targetReps, weightKg: t.targetWeightKg, durationSeconds: t.targetDurationSeconds, distanceM: t.targetDistanceM },
                effectiveTracking(exercise, overrides),
              )
            : "";
          return (
            <li key={e.re.id} className={`flex items-center gap-3 rounded-2xl p-3 ${inSheet ? "bg-surface-2" : "bg-surface"}`}>
              <ExerciseThumb path={exercise?.imagePaths[0]} name={exercise?.name} className="h-10 w-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{exercise?.name ?? "…"}</span>
                {e.re.notes && <span className="block truncate text-sm text-muted">{e.re.notes}</span>}
              </span>
              <span className="shrink-0 text-sm tabular-nums text-muted">{target}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
