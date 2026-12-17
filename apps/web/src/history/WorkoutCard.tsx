import type { WorkoutSummary } from "../data/workouts";
import { navigate } from "../router";
import { formatWorkoutDuration } from "../workout/format";

export function WorkoutCard({ summary: { workout, exerciseCount, setCount, volumeKg } }: { summary: WorkoutSummary }) {
  return (
    <button onClick={() => navigate(`/workouts/${workout.id}`)} className="w-full rounded-2xl bg-surface p-4 text-left active:bg-surface-2">
      <span className="block font-semibold">
        {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}
      </span>
      <span className="mt-1 block text-sm text-muted">
        {formatWorkoutDuration(Date.parse(workout.finishedAt!) - Date.parse(workout.startedAt))} · {exerciseCount}{" "}
        {exerciseCount === 1 ? "exercise" : "exercises"} · {setCount} sets
        {volumeKg > 0 && ` · ${Math.round(volumeKg).toLocaleString()} kg`}
      </span>
    </button>
  );
}
