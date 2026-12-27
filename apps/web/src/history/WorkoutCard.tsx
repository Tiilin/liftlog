import { formatWodResult } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { formatDistance, formatRate, workoutActivity } from "../data/activities";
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
  const logged = useLiveQuery(() => workoutActivity(db, workout.id), [workout.id]);
  // Wait for it, so a run never flashes by as "1 exercise · 1 set".
  if (logged === undefined) return <div className="h-24 rounded-2xl bg-surface" />;
  return (
    <button onClick={() => navigate(`/workouts/${workout.id}`)} className="w-full rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      <span className="flex items-center gap-2 font-semibold">
        {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}
        {workout.variant && <VariantBadge variant={workout.variant} />}
      </span>
      {(workout.wod || logged || routineName || partners) && (
        <span className="block text-sm">{[workout.wod?.name, logged?.activity.label, routineName, partners].filter(Boolean).join(" · ")}</span>
      )}
      <span className="mt-1 block text-sm text-muted">
        {[
          workout.wod?.result && formatWodResult(workout.wod, workout.wod.result),
          logged?.set.distanceM && formatDistance(logged.activity, logged.set.distanceM),
          formatWorkoutDuration(Date.parse(workout.finishedAt!) - Date.parse(workout.startedAt)),
          ...(workout.wod ? [] : logged
            ? [formatRate(logged.activity, logged.set.distanceM, logged.set.durationSeconds)]
            : [`${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`, `${setCount} ${setCount === 1 ? "set" : "sets"}`]),
        ].filter(Boolean).join(" · ")}
        {volumeKg > 0 && ` · ${Math.round(volumeKg).toLocaleString()} kg`}
      </span>
    </button>
  );
}
