import { TRACKING_TYPES, type SupersetPosition, type TrackingType, type WorkoutExercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { getRestSeconds, REST_CHOICES, setRestSeconds } from "../data/rest";
import { exerciseBests, rewardsFor } from "../data/rewards";
import { previousForWorkout } from "../data/routines";
import { useRewards } from "../data/settings";
import { effectiveTracking, setTracking, TRACKING_LABEL, useTrackingOverrides } from "../data/tracking";
import { addSet, listSets, removeExercise, toggleWorkoutSuperset, updateExerciseNotes } from "../data/workouts";
import { NoteField } from "../ui";
import { ExerciseThumb } from "../library/ExerciseImage";
import { formatDuration } from "./format";
import { navigate } from "../router";
import { gridCols, SetRow } from "./SetRow";

export function ExerciseBlock({
  we,
  showRpe,
  superset,
  linkedToNext = false,
  hasNext = false,
}: {
  we: WorkoutExercise;
  showRpe: boolean;
  superset?: SupersetPosition;
  linkedToNext?: boolean;
  hasNext?: boolean;
}) {
  const exercise = useLiveQuery(() => db.exercises.get(we.exerciseId), [we.exerciseId]);
  const sets = useLiveQuery(() => listSets(db, we.id), [we.id]);
  const previous = useLiveQuery(async () => {
    const w = await db.workouts.get(we.workoutId);
    return w ? previousForWorkout(db, w, we.exerciseId) : [];
  }, [we.id]);
  const rest = useLiveQuery(() => getRestSeconds(db, we.exerciseId), [we.exerciseId]);
  const overrides = useTrackingOverrides(db, we.userId);
  const tracking = effectiveTracking(exercise, overrides);
  const rewardsOn = useRewards();
  // All-time bests from finished workouts only (local Dexie, no network); the active workout isn't finished.
  const bests = useLiveQuery(
    () => (rewardsOn && exercise ? exerciseBests(db, we.userId, we.exerciseId, tracking) : undefined),
    [rewardsOn, !!exercise, we.userId, we.exerciseId, tracking],
  );
  if (!sets) return null;
  const rewards = rewardsOn && bests && previous ? rewardsFor(sets, previous, tracking, bests) : undefined;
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
    <section aria-label={exercise?.name ?? "Exercise"} className={`rounded-2xl bg-surface p-3 ${superset?.group ? "border-l-4 border-violet-500" : ""}`}>
      {superset?.letter && (
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-violet-400">
          Superset {superset.letter}
          {!superset.last && <span className="ml-1 font-normal normal-case text-muted">· next exercise, no rest</span>}
        </p>
      )}
      <header className="mb-2 flex items-center justify-between gap-2">
        <button onClick={() => navigate(`/exercises/${we.exerciseId}`)} className="flex min-w-0 items-center gap-3 text-left">
          <ExerciseThumb path={exercise?.imagePaths[0]} name={exercise?.name} className="h-11 w-11" />
          <span className="min-w-0 truncate text-lg font-semibold text-accent">{exercise?.name ?? "…"}</span>
        </button>
        <label className="relative shrink-0 px-2 text-xl text-muted">
          <span aria-hidden="true">⋯</span>
          <select
            aria-label={`${exercise?.name ?? "Exercise"} options`}
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v === "remove") void removeExercise(db, we.id);
              else if (v === "superset") void toggleWorkoutSuperset(db, we.id);
              else if (v.startsWith("rest:")) void setRestSeconds(db, we.exerciseId, Number(v.slice(5)));
              else if (v.startsWith("track:")) {
                const t = v.slice(6) as TrackingType;
                void setTracking(db, we.userId, we.exerciseId, t === exercise?.trackingType ? null : t);
              }
            }}
            className="absolute inset-0 opacity-0"
          >
            <option value="" disabled>Options</option>
            <optgroup label="Rest timer">
              {REST_CHOICES.map((sec) => (
                <option key={sec} value={`rest:${sec}`}>
                  {sec === 0 ? "Rest timer off" : `Rest ${formatDuration(sec)}`}{sec === rest ? " ✓" : ""}
                </option>
              ))}
            </optgroup>
            <optgroup label="Log as">
              {TRACKING_TYPES.map((t) => (
                <option key={t} value={`track:${t}`}>
                  Log as {TRACKING_LABEL[t].toLowerCase()}
                  {t === tracking ? " ✓" : ""}
                </option>
              ))}
            </optgroup>
            {hasNext && <option value="superset">{linkedToNext ? "Unlink superset with next" : "Superset with next"}</option>}
            <option value="remove">Remove exercise</option>
          </select>
        </label>
      </header>
      <NoteField label={`${exercise?.name ?? "Exercise"} notes`} value={we.notes ?? ""} onCommit={(v) => void updateExerciseNotes(db, we.id, v)} className="-mt-1 mb-1" />
      <p className="mb-2 text-xs text-muted">
        {superset?.group && !superset.last ? "Rest after the last exercise in the superset" : rest === 0 ? "Rest timer off" : rest ? `Rest ${formatDuration(rest)}` : ""}
      </p>

      <div role="table" aria-label={`${exercise?.name ?? "Exercise"} sets`} className="flex flex-col gap-1">
        <div role="row" className="grid gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted" style={{ gridTemplateColumns: gridCols(tracking, showRpe) }}>
          <span className="text-center">Set</span>
          <span>Previous</span>
          {heads.map((h) => <span key={h} className="text-center">{h}</span>)}
          <span className="text-right">✓</span>
        </div>
        {sets.map((s, i) => (
          <SetRow key={s.id} set={s} workoutId={we.workoutId} exerciseId={we.exerciseId} label={labels[i]!} previous={previous?.[i]} tracking={tracking} showRpe={showRpe} restAfter={!superset?.group || superset.last} barbell={exercise?.equipment === "barbell"} reward={rewards?.get(s.id)} />
        ))}
      </div>
      <button onClick={() => addSet(db, we)} className="mt-2 w-full rounded-lg bg-surface-2 py-2 text-sm font-semibold active:bg-border">
        + Add set
      </button>
    </section>
  );
}
