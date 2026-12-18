import { isoWeek, type Variant } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { exercisesForVariant, lastVariant, startRoutineWorkout, type RoutineFull } from "../data/routines";
import { effectiveTracking, formatTarget, useTrackingOverrides } from "../data/tracking";
import { ChevronRight } from "../icons";
import { ExerciseDetail } from "../library/ExerciseDetail";
import { ExerciseThumb } from "../library/ExerciseImage";
import { Button } from "../ui";

/** Bottom sheet to start a routine with the suggested heavy/light variant (one tap to switch). */
export function StartRoutineSheet({
  full,
  suggested,
  userId,
  onClose,
  onEdit,
}: {
  full: RoutineFull;
  suggested: Variant;
  userId: string;
  onClose: () => void;
  onEdit: () => void;
}) {
  const { routine } = full;
  const [variant, setVariant] = useState<Variant>(suggested);
  // Preview what this session will contain: "both" exercises plus the chosen variant's own.
  const exercises = exercisesForVariant(full, variant);
  /** Exercise shown on top of the sheet; Back returns to the routine. */
  const [info, setInfo] = useState<string | null>(null);
  const last = useLiveQuery(() => lastVariant(db, routine.id), [routine.id]);
  const names = useLiveQuery(() => db.exercises.bulkGet(exercises.map((e) => e.re.exerciseId)), [routine.id, variant, full]);
  const overrides = useTrackingOverrides(db, userId);

  const reason =
    routine.alternation === "weekly"
      ? `Week ${isoWeek(new Date())} · heavy in ${routine.heavyWeekParity} weeks`
      : routine.alternation === "per_session"
        ? last
          ? `Last time: ${last === "heavy" ? "Heavy" : "Light"}`
          : "First session"
        : "You choose each time";

  return (
    <div role="dialog" aria-modal="true" aria-label={`Start ${routine.name}`} className="fixed inset-0 z-30 flex items-end bg-black/60" onClick={onClose}>
      <div
        className="mx-auto w-full max-w-md rounded-t-3xl bg-surface p-5"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">{routine.name}</h2>
          <button onClick={onEdit} className="text-sm font-semibold text-accent">Edit</button>
        </div>

        {routine.variantsEnabled && (
          <>
            <div role="radiogroup" aria-label="Variant" className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
              {(["heavy", "light"] as const).map((v) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={variant === v}
                  onClick={() => setVariant(v)}
                  className={`rounded-lg py-2 font-semibold ${variant === v ? (v === "heavy" ? "bg-orange-500 text-white" : "bg-sky-500 text-white") : "text-muted"}`}
                >
                  {v === "heavy" ? "Heavy" : "Light"}
                  {v === suggested && <span className="ml-1 text-xs font-normal opacity-80">· suggested</span>}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">{reason}</p>
          </>
        )}

        <ul className="mt-4 flex max-h-64 flex-col gap-2 overflow-y-auto">
          {exercises.map((e, i) => {
            const t = e.targets[routine.variantsEnabled ? variant : "heavy"];
            const target = t
              ? formatTarget(
                  { sets: t.targetSets, reps: t.targetReps, weightKg: t.targetWeightKg, durationSeconds: t.targetDurationSeconds, distanceM: t.targetDistanceM },
                  effectiveTracking(names?.[i] ?? undefined, overrides),
                )
              : "";
            return (
              <li key={e.re.id}>
                <button
                  onClick={() => setInfo(e.re.exerciseId)}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xl px-2 py-1 text-left text-sm active:bg-surface-2"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <ExerciseThumb path={names?.[i]?.imagePaths[0]} name={names?.[i]?.name} className="h-9 w-9" />
                    <span className="truncate">{names?.[i]?.name ?? "…"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 tabular-nums text-muted">
                    {target}
                    <ChevronRight />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <Button
          className="mt-5"
          onClick={async () => {
            await startRoutineWorkout(db, userId, routine.id, variant);
            onClose();
          }}
        >
          Start {routine.variantsEnabled ? (variant === "heavy" ? "heavy" : "light") : ""} workout
        </Button>
      </div>
      {info && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)" }} onClick={(e) => e.stopPropagation()}>
          <ExerciseDetail id={info} userId={userId} onBack={() => setInfo(null)} />
        </div>
      )}
    </div>
  );
}
