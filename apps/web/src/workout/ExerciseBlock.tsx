import type { WorkoutExercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { addSet, getPreviousSets, listSets, removeExercise } from "../data/workouts";
import { navigate } from "../router";
import { gridCols, SetRow } from "./SetRow";

export function ExerciseBlock({ we, showRpe }: { we: WorkoutExercise; showRpe: boolean }) {
  const exercise = useLiveQuery(() => db.exercises.get(we.exerciseId), [we.exerciseId]);
  const sets = useLiveQuery(() => listSets(db, we.id), [we.id]);
  const previous = useLiveQuery(() => getPreviousSets(db, we.userId, we.exerciseId, we.workoutId), [we.id]);
  if (!sets) return null;

  const tracking = exercise?.trackingType ?? "weight_reps";
  const heads = [
    tracking === "weight_reps" && "kg",
    tracking === "distance_duration" && "km",
    (tracking === "weight_reps" || tracking === "reps_only") && "Reps",
    (tracking === "duration" || tracking === "distance_duration") && "Time",
    showRpe && "RPE",
  ].filter(Boolean) as string[];

  // Number normal sets 1, 2, 3… (warm-ups etc. show a letter instead).
  let n = 0;
  const labels = sets.map((s) => (s.setType === "warmup" ? "W" : String(++n)));

  return (
    <section aria-label={exercise?.name ?? "Exercise"} className="rounded-2xl bg-surface p-3">
      <header className="mb-2 flex items-center justify-between gap-2">
        <button onClick={() => navigate(`/exercises/${we.exerciseId}`)} className="min-w-0 truncate text-left text-lg font-semibold text-accent">
          {exercise?.name ?? "…"}
        </button>
        <label className="relative shrink-0 px-2 text-xl text-muted">
          <span aria-hidden="true">⋯</span>
          <select
            aria-label={`${exercise?.name ?? "Exercise"} options`}
            value=""
            onChange={(e) => e.target.value === "remove" && removeExercise(db, we.id)}
            className="absolute inset-0 opacity-0"
          >
            <option value="" disabled>Options</option>
            <option value="remove">Remove exercise</option>
          </select>
        </label>
      </header>

      <div role="table" aria-label={`${exercise?.name ?? "Exercise"} sets`} className="flex flex-col gap-1">
        <div role="row" className="grid gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted" style={{ gridTemplateColumns: gridCols(tracking, showRpe) }}>
          <span className="text-center">Set</span>
          <span>Previous</span>
          {heads.map((h) => <span key={h} className="text-center">{h}</span>)}
          <span className="text-right">✓</span>
        </div>
        {sets.map((s, i) => (
          <SetRow key={s.id} set={s} label={labels[i]!} previous={previous?.[i]} tracking={tracking} showRpe={showRpe} />
        ))}
      </div>
      <button onClick={() => addSet(db, we)} className="mt-2 w-full rounded-lg bg-surface-2 py-2 text-sm font-semibold active:bg-border">
        + Add set
      </button>
    </section>
  );
}
