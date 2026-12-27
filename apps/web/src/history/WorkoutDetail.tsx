import { workoutPartners } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { workoutActivity } from "../data/activities";
import { workoutDetail } from "../data/history";
import { workoutFacts } from "../data/profile-stats";
import { recordsBySet } from "../data/records";
import { trainedMuscles } from "../data/muscles";
import { setWorkoutPartners } from "../data/partners";
import { requestSync } from "../data/sync";
import { trackingOverrides } from "../data/tracking";
import { discardWorkout } from "../data/workouts";
import { ChevronLeft } from "../icons";
import { MuscleMap } from "../MuscleMap";
import { navigate } from "../router";
import { Button } from "../ui";
import { formatWorkoutDuration } from "../workout/format";
import { LoggedExercises } from "./LoggedExercises";
import { WorkoutVolumeBadge } from "./WorkoutVolumeBadge";
import { workoutVolume } from "../data/workout-badges";
import { confirmDialog } from "../dialog";
import { AddedWorkout } from "../friends/Confirmed";
import { useFriendsToTag } from "../friends/store";
import { WodLogged } from "../wod/WodLogged";
import { ActivityDetail } from "./ActivityDetail";
import { PartnerChip } from "../workout/PartnerChip";
import { PartnerSession } from "../workout/PartnerSession";

export function WorkoutDetail({ id, userId }: { id: string; userId: string }) {
  const partners = useFriendsToTag(userId);
  const detail = useLiveQuery(async () => (await workoutDetail(db, id)) ?? null, [id]);
  const overrides = useLiveQuery(async () => {
    const w = await db.workouts.get(id);
    return w ? trackingOverrides(db, w.userId) : undefined;
  }, [id]);
  const logged = useLiveQuery(() => workoutActivity(db, id), [id]);
  // Replays the whole history, so the page shows first and the records follow.
  const records = useLiveQuery(async () => recordsBySet((await workoutFacts(db, userId)).find((f) => f.workout.id === id)?.records ?? []), [id, userId]);
  const back = () => (history.length > 1 ? history.back() : navigate("/history", { replace: true }));
  if (detail === undefined || logged === undefined) return null;
  if (detail === null) {
    return (
      <main className="mx-auto max-w-md px-4 pt-4">
        <button onClick={back} className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
        <MissingWorkout key={id} />
      </main>
    );
  }
  const { workout, exercises } = detail;
  if (workout.wod?.result) return <WodLogged workout={workout} wod={workout.wod} result={workout.wod.result} partners={partners} onBack={back} />;
  if (logged) return <ActivityDetail workout={workout} logged={logged} partners={partners} onBack={back} />;
  const tagged = workoutPartners(workout);
  const volume = workoutVolume(exercises.flatMap((e) => e.sets));
  const sets = exercises.reduce((a, e) => a + e.sets.length, 0);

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
      {(partners.length > 0 || tagged.length > 0) && (
        <PartnerChip
          partners={partners}
          value={tagged}
          finished
          onChange={(p) => void setWorkoutPartners(db, workout.id, p).then(requestSync)}
          className="mt-3"
        />
      )}
      <PartnerSession workoutId={workout.id} userId={userId} className="mt-3" />
      <WorkoutVolumeBadge volumeKg={volume} />
      <MuscleMap muscles={trainedMuscles(exercises)} className="mt-4" />
      <LoggedExercises exercises={exercises} overrides={overrides} records={records} />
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
