import { formatElapsed, workoutPartners, type Workout } from "@liftlog/shared";
import { useState } from "react";
import { inMetres, saveActivity, type LoggedActivity } from "../data/activities";
import { activityStats, activityTitle, whenLabel, type Trend } from "../activity/post";
import { PostHeader } from "../activity/PostHeader";
import type { Stat } from "../activity/Stats";
import { TrendBars } from "../activity/TrendBars";
import { db } from "../data/db";
import { setWorkoutPartners } from "../data/partners";
import { requestSync } from "../data/sync";
import { discardWorkout } from "../data/workouts";
import { confirmDialog } from "../dialog";
import type { useFriendsToTag } from "../friends/store";
import { ChevronLeft, WatchIcon } from "../icons";
import { Button } from "../ui";
import { ActivityResultSheet } from "../workout/ActivityResultSheet";
import { OwnHighFives } from "../friends/OwnHighFives";
import { PartnerChip } from "../workout/PartnerChip";

/** A finished run, ride, walk or swim. */
export function ActivityDetail({ workout, logged, trend, partners, onBack }: { workout: Workout; logged: LoggedActivity; trend: Trend | null; partners: ReturnType<typeof useFriendsToTag>; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  const { activity, set } = logged;
  const tagged = workoutPartners(workout);

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this workout?", message: "This can't be undone.", confirmLabel: "Delete workout", destructive: true }))) return;
    await discardWorkout(db, workout.id);
    requestSync();
    onBack();
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <div className="flex items-center justify-between">
        <button onClick={onBack} data-back className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
        <button onClick={() => setEditing(true)} className="px-1 py-1 font-semibold text-accent">Edit</button>
      </div>
      <PostHeader
        kind={activity}
        when={whenLabel(workout.startedAt)}
        title={activityTitle(activity, new Date(workout.startedAt))}
        stats={[
          ...activityStats(activity, set.distanceM, null),
          ...activityStats(activity, set.distanceM, set.durationSeconds).filter(([label]) => label !== "Distance" && label !== "Time"),
          ["Time", formatElapsed((set.durationSeconds ?? 0) * 1000)],
          ...(workout.avgHeartRate != null ? [["Heart rate", `${workout.avgHeartRate} bpm`] satisfies Stat] : []),
          ...(workout.climbM != null && !inMetres(activity) ? [["Climb", `${workout.climbM} m`] satisfies Stat] : []),
        ]}
      />
      <OwnHighFives userId={workout.userId} workoutId={workout.id} className="mt-4" />
      {trend && <TrendBars trend={trend} large className="mt-5 rounded-2xl bg-surface p-4" />}
      {workout.garminActivityId && <p className="mt-3 flex items-center gap-2 px-1 text-sm text-muted"><WatchIcon size={16} />From your Garmin watch</p>}
      {workout.notes && <p aria-label="Note" className="mt-3 whitespace-pre-line rounded-2xl bg-surface p-4 text-sm text-note">{workout.notes}</p>}
      {(partners.length > 0 || tagged.length > 0) && (
        <PartnerChip partners={partners} value={tagged} finished onChange={(p) => void setWorkoutPartners(db, workout.id, p).then(requestSync)} className="mt-3" />
      )}
      <Button variant="ghost" onClick={() => void remove()} className="mt-4 text-danger">Delete workout</Button>
      {editing && (
        <ActivityResultSheet
          activity={activity}
          title={`Edit ${activity.label.toLowerCase()}`}
          initial={{ distanceM: set.distanceM, durationSeconds: set.durationSeconds ?? 0, notes: workout.notes }}
          onSave={async (r) => {
            await saveActivity(db, workout, logged, r);
            requestSync();
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
          closeLabel="Cancel"
        />
      )}
    </main>
  );
}
