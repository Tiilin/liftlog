import { formatWodResult, isWorkingSet, workoutPartners } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { db } from "../data/db";
import { workoutActivity } from "../data/activities";
import { workoutDetail } from "../data/history";
import { workoutFacts } from "../data/profile-stats";
import { recordsBySet } from "../data/records";
import { trainedMuscles } from "../data/muscles";
import { stretchMinutes } from "../data/stretch-plan";
import { setWorkoutPartners } from "../data/partners";
import { requestSync } from "../data/sync";
import { trackingOverrides } from "../data/tracking";
import { discardWorkout } from "../data/workouts";
import { MuscleSplit } from "../activity/MuscleSplit";
import { muscleSplit, trendOf, whenLabel } from "../activity/post";
import { PostHeader } from "../activity/PostHeader";
import type { Stat } from "../activity/Stats";
import { muscleLabel } from "../data/social";
import { routineNameFor } from "../data/routine-shares";
import { ChevronLeft, TrophyIcon } from "../icons";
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
import { isSession } from "../data/routine-kind";
import { sessionFromWorkout } from "../data/sessions";
import { changeFirst } from "../session/SessionBuilder";
import { SessionLogged } from "../session/SessionLogged";
import { ActivityDetail } from "./ActivityDetail";
import { OwnHighFives } from "../friends/OwnHighFives";
import { PlaceChip } from "../workout/PlaceChip";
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
  const facts = useLiveQuery(() => workoutFacts(db, userId), [userId]);
  const mine = facts?.find((f) => f.workout.id === id);
  const records = useMemo(() => recordsBySet(mine?.records ?? []), [mine]);
  const routineName = useLiveQuery(async () => routineNameFor(db, (await db.workouts.get(id))?.routineId ?? null), [id]);
  /** Done from a saved session, so there is nothing to save. */
  const saved = useLiveQuery(async () => { const r = (await db.workouts.get(id))?.routineId; return !!r && isSession((await db.routines.get(r)) ?? {}); }, [id]);
  const back = () => (history.length > 1 ? history.back() : navigate("/history", { replace: true }));
  if (detail === undefined || logged === undefined || routineName === undefined) return null;
  if (detail === null) {
    return (
      <main className="mx-auto max-w-md px-4 pt-4">
        <button onClick={back} data-back className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
        <MissingWorkout key={id} />
      </main>
    );
  }
  const { workout, exercises } = detail;
  if (workout.wod?.result && !workout.session) return <WodLogged workout={workout} wod={workout.wod} result={workout.wod.result} partners={partners} onBack={back} />;
  if (logged) return <ActivityDetail workout={workout} logged={logged} trend={mine && facts ? trendOf(mine, facts) : null} partners={partners} onBack={back} />;
  const tagged = workoutPartners(workout);
  const volume = workoutVolume(exercises.flatMap((e) => e.sets));
  const sets = exercises.reduce((a, e) => a + e.sets.filter(isWorkingSet).length, 0);

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this workout?", message: "This can't be undone.", confirmLabel: "Delete workout", destructive: true }))) return;
    await discardWorkout(db, workout.id);
    requestSync();
    back();
  }

  /** One strength part is a routine, not a session. */
  const block = workout.session?.parts.length === 1 && workout.session.parts[0]!.kind === "strength";
  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <button onClick={back} data-back className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
      <PostHeader
        kind={workout.session ? "session" : "strength"}
        when={whenLabel(workout.startedAt)}
        title={workout.session?.name ?? routineName ?? (mine ? muscleLabel(mine) : "Workout")}
        variant={workout.variant}
        stats={[
          ["Time", workout.finishedAt ? formatWorkoutDuration(Date.parse(workout.finishedAt) - Date.parse(workout.startedAt)) : "–"],
          ...(volume ? [["Volume", `${Math.round(volume).toLocaleString()} kg`] satisfies Stat] : []),
          ...(sets || !workout.session ? [["Sets", String(sets)] satisfies Stat] : []),
          ...(workout.session && workout.wod?.result ? [[workout.wod.name, formatWodResult(workout.wod, workout.wod.result)] satisfies Stat] : []),
        ]}
      />
      <OwnHighFives userId={userId} workoutId={workout.id} className="mt-4" />
      {!!mine?.records.length && (
        <p className="mt-4 flex items-center gap-1.5 font-semibold">
          <span className="text-amber-500"><TrophyIcon size={18} strokeWidth={2.5} /></span>
          {mine.records.length} new {mine.records.length === 1 ? "record" : "records"}
        </p>
      )}
      {workout.notes && <p aria-label="Note" className="mt-4 whitespace-pre-line text-note">{workout.notes}</p>}
      <AddedWorkout workoutId={workout.id} />
      <PlaceChip workout={workout} finished className="mt-4" />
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
      {exercises.length > 0 && <MuscleSplit
        muscles={trainedMuscles(exercises)}
        split={muscleSplit(exercises.flatMap((e) => (e.exercise ? [{ ...e.exercise, sets: e.sets.filter(isWorkingSet).length }] : [])))}
        className="mt-4"
      />}
      {workout.session ? <SessionLogged workout={workout} session={workout.session} exercises={exercises} overrides={overrides} records={records} /> : <LoggedExercises exercises={exercises} overrides={overrides} records={records} />}
      {workout.stretch && (
        <section aria-label="Stretching" className="mt-4 rounded-2xl bg-surface p-4">
          <p className="flex justify-between gap-3 font-semibold"><span>Stretched afterwards</span><span className="shrink-0 tabular-nums text-muted">{stretchMinutes(workout.stretch.seconds)}</span></p>
          <p className="mt-1 text-sm text-muted">{workout.stretch.names.join(", ")}</p>
        </section>
      )}
      {workout.session && !saved && !block && <Button variant="secondary" onClick={() => void sessionFromWorkout(db, workout).then((d) => d && changeFirst(d))} className="mt-4">
        Save as session
      </Button>}
      {(!workout.session || block) && <Button variant="secondary" onClick={() => navigate(`/routines/new?from=${workout.id}`)} className="mt-4">
        Save as routine
      </Button>}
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
