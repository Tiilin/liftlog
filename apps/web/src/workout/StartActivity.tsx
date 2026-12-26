import type { Exercise, WorkoutSet } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { ACTIVITIES, activityFor, formatKm, formatRate, lastResult, startActivity, type Activity } from "../data/activities";
import { db } from "../data/db";
import { ChevronRight } from "../icons";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { ActivityIcon } from "./ActivityIcon";
import { formatElapsed } from "./format";

const describe = (activity: Activity, s: WorkoutSet) =>
  [s.distanceM && formatKm(s.distanceM), s.durationSeconds && formatElapsed(s.durationSeconds * 1000), formatRate(activity, s.distanceM, s.durationSeconds)].filter(Boolean).join(" · ");

/** Run, trail run, mountain bike, ride or walk, each with last time's result. */
export function ActivityPicker({ userId, onPick, onClose }: { userId: string; onPick: (activity: Activity, exercise: Exercise) => void; onClose: () => void }) {
  const rows = useLiveQuery(async () => {
    const bySlug = new Map((await db.exercises.filter((e) => !e.isCustom && !e.deletedAt && activityFor(e) !== null).toArray()).map((e) => [e.slug, e]));
    const found = ACTIVITIES.map((activity) => ({ activity, exercise: bySlug.get(activity.slug) }));
    return Promise.all(found.flatMap(({ activity, exercise }) => (exercise ? [lastResult(db, userId, exercise.id).then((last) => ({ activity, exercise, last }))] : [])));
  }, [userId]);
  return (
    <Sheet label="Start activity" title="Start activity" onClose={onClose}>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {rows?.map(({ activity, exercise, last }) => (
          <li key={activity.slug}>
            <button onClick={() => onPick(activity, exercise)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-border">
              <span className="text-accent"><ActivityIcon activity={activity} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{activity.label}</span>
                {last && <span className="block text-sm tabular-nums text-muted">Last: {describe(activity, last)}</span>}
              </span>
              <span className="text-muted"><ChevronRight /></span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** The clock starts on a tap of its own, so there is time to tie shoes or start a watch first. */
export function ReadySheet({ activity, exercise, userId, onClose }: { activity: Activity; exercise: Exercise; userId: string; onClose: () => void }) {
  return (
    <Sheet label={`Start ${activity.label.toLowerCase()}`} onClose={onClose}>
      <div className="flex flex-col items-center px-1 pb-1 pt-2 text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-surface-2 text-accent"><ActivityIcon activity={activity} size={40} /></span>
        <h2 className="mt-3 text-2xl font-bold">{activity.label}</h2>
        <p className="mt-1 text-sm text-muted">The clock keeps going when the phone is locked. You enter the distance afterwards.</p>
        <Button className="mt-5" onClick={() => void startActivity(db, userId, exercise.id)}>Start clock</Button>
        <button onClick={onClose} className="mt-1 w-full py-3 font-semibold text-accent">Cancel</button>
      </div>
    </Sheet>
  );
}
