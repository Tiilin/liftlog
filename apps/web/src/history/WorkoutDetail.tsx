import { supersetPositions } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { workoutDetail } from "../data/history";
import { trainedMuscles } from "../data/muscles";
import { setWorkoutPartner, taggedPartner } from "../data/partners";
import { requestSync } from "../data/sync";
import { effectiveTracking, trackingOverrides } from "../data/tracking";
import { discardWorkout } from "../data/workouts";
import { ChevronLeft } from "../icons";
import { MuscleMap } from "../MuscleMap";
import { navigate } from "../router";
import { Button } from "../ui";
import { formatWorkoutDuration } from "../workout/format";
import { formatSet } from "./format-set";
import { WorkoutVolumeBadge } from "./WorkoutVolumeBadge";
import { workoutVolume } from "../data/workout-badges";
import { ExerciseThumb } from "../library/ExerciseImage";
import { confirmDialog } from "../dialog";
import { AddedWorkout } from "../friends/Confirmed";
import { useFriendsToTag } from "../friends/store";
import { PartnerChip } from "../workout/PartnerChip";
import { PartnerSession } from "../workout/PartnerSession";

export function WorkoutDetail({ id, userId }: { id: string; userId: string }) {
  const partners = useFriendsToTag(userId);
  const detail = useLiveQuery(async () => (await workoutDetail(db, id)) ?? null, [id]);
  const overrides = useLiveQuery(async () => {
    const w = await db.workouts.get(id);
    return w ? trackingOverrides(db, w.userId) : undefined;
  }, [id]);
  const back = () => (history.length > 1 ? history.back() : navigate("/history", { replace: true }));
  if (detail === undefined) return null;
  if (detail === null) {
    return (
      <main className="mx-auto max-w-md px-4 pt-4">
        <button onClick={back} className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
        <MissingWorkout key={id} />
      </main>
    );
  }
  const { workout, exercises } = detail;
  const partner = taggedPartner(workout);
  const volume = workoutVolume(exercises.flatMap((e) => e.sets));
  const sets = exercises.reduce((a, e) => a + e.sets.length, 0);
  const positions = supersetPositions(exercises.map((e) => e.we.supersetGroup));

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this workout?", message: "This can't be undone.", confirmLabel: "Delete workout", destructive: true }))) return;
    await discardWorkout(db, workout.id);
    requestSync();
    back();
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <button onClick={back} className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
      <h1 className="mt-2 text-2xl font-bold">
        {new Date(workout.startedAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
      </h1>
      <AddedWorkout workoutId={workout.id} />
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          ["Duration", workout.finishedAt ? formatWorkoutDuration(Date.parse(workout.finishedAt) - Date.parse(workout.startedAt)) : "–"],
          ["Sets", String(sets)],
          ["Volume", volume ? `${Math.round(volume).toLocaleString()} kg` : "–"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-surface p-3">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {(partners.length > 0 || partner) && (
        <PartnerChip
          partners={partners}
          value={partner}
          onChange={(p) => void setWorkoutPartner(db, workout.id, p).then(requestSync)}
          className="mt-3"
        />
      )}
      <PartnerSession workoutId={workout.id} userId={userId} className="mt-3" />
      <WorkoutVolumeBadge volumeKg={volume} />
      <MuscleMap muscles={trainedMuscles(exercises)} className="mt-4" />
      <ul className="mt-4 flex flex-col gap-3">
        {exercises.map(({ we, exercise, sets }, i) => (
          <li key={we.id} className={`rounded-2xl bg-surface p-4 ${positions[i]?.group ? "border-l-4 border-violet-500" : ""}`}>
            {positions[i]?.first && <p className="text-xs font-semibold uppercase tracking-wide text-violet-400">Superset {positions[i]!.letter}</p>}
            <button onClick={() => navigate(`/exercises/${we.exerciseId}`)} className="flex items-center gap-3 text-left">
              <ExerciseThumb path={exercise?.imagePaths[0]} name={exercise?.name} className="h-10 w-10" />
              <span className="font-semibold text-accent">{exercise?.name ?? "Exercise"}</span>
            </button>
            {we.notes && <p className="mt-1 whitespace-pre-line text-sm text-note">{we.notes}</p>}
            <ol className="mt-2 flex flex-col gap-1 text-sm">
              {sets.map((s, i) => (
                <li key={s.id} className="flex gap-3">
                  <span className="w-5 text-muted">{i + 1}</span>
                  <span className="tabular-nums">{formatSet(s, effectiveTracking(exercise, overrides))}</span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={() => navigate(`/routines/new?from=${workout.id}`)} className="mt-4">
        Save as routine
      </Button>
      <Button variant="ghost" onClick={remove} className="text-danger">Delete workout</Button>
    </main>
  );
}

/**
 * A push can open a workout before it has synced to this phone. Ask for a sync once and give it a moment; the page shows the workout when it lands.
 */
function MissingWorkout() {
  const [waiting, setWaiting] = useState(true);
  useEffect(() => {
    requestSync();
    const t = setTimeout(() => setWaiting(false), 10_000);
    return () => clearTimeout(t);
  }, []);
  return <p role="status" className="mt-8 text-center text-muted">{waiting ? "Loading workout…" : "Workout not found."}</p>;
}
