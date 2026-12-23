import type { Exercise, Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { exercisesForVariant, type RoutineFull } from "../data/routines";
import { effectiveTracking, useTrackingOverrides } from "../data/tracking";
import { ExerciseLines } from "./ExerciseLines";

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

      <ExerciseLines
        entries={exercises}
        variant={routine.variantsEnabled ? view : "heavy"}
        exerciseAt={(i) => local?.[i] ?? extra.find((x) => x.id === exercises[i]?.re.exerciseId)}
        trackingOf={(e) => effectiveTracking(e, overrides)}
        raised={inSheet}
      />
    </>
  );
}
