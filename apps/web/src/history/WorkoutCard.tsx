import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { withPartners } from "../data/partners";
import { routineNameFor } from "../data/routine-shares";
import type { WorkoutSummary } from "../data/workouts";
import { VariantBadge } from "../routines/VariantBadge";
import { navigate } from "../router";
import { formatWorkoutDuration } from "../workout/format";

export function WorkoutCard({ summary: { workout, exerciseCount, setCount, volumeKg } }: { summary: WorkoutSummary }) {
  const routineName = useLiveQuery(() => routineNameFor(db, workout.routineId), [workout.routineId]);
  const partners = withPartners(workout);
  return (
    <button onClick={() => navigate(`/workouts/${workout.id}`)} className="w-full rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      <span className="flex items-center gap-2 font-semibold">
        {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}
        {workout.variant && <VariantBadge variant={workout.variant} />}
      </span>
      {(routineName || partners) && (
        <span className="block text-sm">{[routineName, partners].filter(Boolean).join(" · ")}</span>
      )}
      <span className="mt-1 block text-sm text-muted">
        {formatWorkoutDuration(Date.parse(workout.finishedAt!) - Date.parse(workout.startedAt))} · {exerciseCount}{" "}
        {exerciseCount === 1 ? "exercise" : "exercises"} · {setCount} {setCount === 1 ? "set" : "sets"}
        {volumeKg > 0 && ` · ${Math.round(volumeKg).toLocaleString()} kg`}
      </span>
    </button>
  );
}
