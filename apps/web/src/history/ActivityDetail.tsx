import { workoutPartners, type Workout } from "@liftlog/shared";
import { useState } from "react";
import { formatDistance, formatRate, inMetres, rateLabel, saveActivity, type LoggedActivity } from "../data/activities";
import { db } from "../data/db";
import { setWorkoutPartners } from "../data/partners";
import { requestSync } from "../data/sync";
import { discardWorkout } from "../data/workouts";
import { confirmDialog } from "../dialog";
import type { useFriendsToTag } from "../friends/store";
import { ChevronLeft, WatchIcon } from "../icons";
import { Button } from "../ui";
import { ActivityIcon } from "../workout/ActivityIcon";
import { ActivityResultSheet } from "../workout/ActivityResultSheet";
import { formatElapsed } from "../workout/format";
import { PartnerChip } from "../workout/PartnerChip";

/** A finished run, ride, walk or swim. */
export function ActivityDetail({ workout, logged, partners, onBack }: { workout: Workout; logged: LoggedActivity; partners: ReturnType<typeof useFriendsToTag>; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  const { activity, set } = logged;
  const tagged = workoutPartners(workout);
  const started = new Date(workout.startedAt);

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this workout?", message: "This can't be undone.", confirmLabel: "Delete workout", destructive: true }))) return;
    await discardWorkout(db, workout.id);
    requestSync();
    onBack();
  }

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
        <button onClick={() => setEditing(true)} className="px-1 py-1 font-semibold text-accent">Edit</button>
      </div>
      <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold">
        <span className="text-accent"><ActivityIcon activity={activity} size={28} /></span>
        {activity.label}
      </h1>
      <p className="mt-1 text-muted">
        {started.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, {started.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
      </p>
      <dl className="mt-4 rounded-2xl bg-surface p-5">
        <dt className="text-sm text-muted">Distance</dt>
        <dd className="text-5xl font-bold tabular-nums">{set.distanceM ? formatDistance(activity, set.distanceM) : "–"}</dd>
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4">
          <div>
            <dt className="text-sm text-muted">Time</dt>
            <dd className="text-xl font-semibold tabular-nums">{formatElapsed((set.durationSeconds ?? 0) * 1000)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">{rateLabel(activity)}</dt>
            <dd className="text-xl font-semibold tabular-nums">{formatRate(activity, set.distanceM, set.durationSeconds) ?? "–"}</dd>
          </div>
          {workout.avgHeartRate != null && (
            <div>
              <dt className="text-sm text-muted">Average heart rate</dt>
              <dd className="text-xl font-semibold tabular-nums">{workout.avgHeartRate} bpm</dd>
            </div>
          )}
          {workout.climbM != null && !inMetres(activity) && (
            <div>
              <dt className="text-sm text-muted">Climb</dt>
              <dd className="text-xl font-semibold tabular-nums">{workout.climbM} m</dd>
            </div>
          )}
        </div>
      </dl>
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
