import { isLinkedToNext, supersetPositions, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { clearTimer } from "../data/rest";
import { setWorkoutPartner, taggedPartner } from "../data/partners";
import { requestSync } from "../data/sync";
import { finishPageFacts } from "../data/finish-page";
import { dismissFinishSummary, saveFinishSummary, workoutRewards } from "../data/rewards";
import { useRewards, useShowRpe, useWeeklyGoal } from "../data/settings";
import { addExercises, countIncompleteSets, discardWorkout, finishWorkout, listWorkoutExercises } from "../data/workouts";
import { useFriendsToTag } from "../friends/store";
import { ProfileButton } from "../ProfileButton";
import { VariantBadge } from "../routines/VariantBadge";
import { Button } from "../ui";
import { ExerciseBlock } from "./ExerciseBlock";
import { ExercisePicker } from "./ExercisePicker";
import { formatElapsed } from "./format";
import { PartnerPicker } from "./PartnerPicker";
import { usePartnerLastSets } from "./usePartnerLastSets";
import { useWakeLock } from "./useWakeLock";
import { alertDialog, confirmDialog } from "../dialog";

export function ActiveWorkout({ workout }: { workout: Workout }) {
  useWakeLock();
  const showRpe = useShowRpe();
  const rewardsOn = useRewards();
  const weeklyGoal = useWeeklyGoal();
  const exercises = useLiveQuery(() => listWorkoutExercises(db, workout.id), [workout.id]);
  const routine = useLiveQuery(async () => (workout.routineId ? ((await db.routines.get(workout.routineId)) ?? null) : null), [workout.routineId]);
  const partners = useFriendsToTag(workout.userId);
  const partner = taggedPartner(workout);
  const partnerSets = usePartnerLastSets(workout, partner, exercises);
  const [picking, setPicking] = useState(false);
  const positions = supersetPositions((exercises ?? []).map((x) => x.supersetGroup));
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function finish() {
    const incomplete = await countIncompleteSets(db, workout.id);
    if (incomplete > 0 && !(await confirmDialog({ title: "Finish anyway?", message: `${incomplete} ${incomplete === 1 ? "set is" : "sets are"} not completed and will be removed.`, confirmLabel: "Finish workout" }))) return;
    await clearTimer(db);
    // Rewards are judged against history, so compute them before this workout joins it.
    const rewards = rewardsOn ? await workoutRewards(db, workout) : null;
    // Saved before finishing so the achievement popup waits for the finish page, which shows them itself.
    if (rewards) await saveFinishSummary(db, { ...rewards, workoutId: workout.id, ready: false });
    const saved = await finishWorkout(db, workout.id);
    if (rewards) {
      const page = saved ? await finishPageFacts(db, workout.id, rewards, weeklyGoal).catch(() => null) : null;
      if (page) await saveFinishSummary(db, page);
      else await dismissFinishSummary(db);
    }
    requestSync();
    if (!saved) void alertDialog({ title: "Workout discarded", message: "Nothing was logged, so the workout was discarded." });
  }

  async function discard() {
    if (!(await confirmDialog({ title: "Discard this workout?", message: "Everything logged in it will be removed.", confirmLabel: "Discard workout", destructive: true }))) return;
    await clearTimer(db);
    await discardWorkout(db, workout.id);
    requestSync();
  }

  return (
    <main className="mx-auto max-w-md pb-48">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-bg/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <span className="truncate">{routine?.name ?? "Workout"}</span>
            {workout.variant && <VariantBadge variant={workout.variant} />}
          </h1>
          <p className="text-sm tabular-nums text-muted" aria-label="Elapsed time">{formatElapsed(now - Date.parse(workout.startedAt))}</p>
        </div>
        <div className="flex shrink-0 items-center gap-4 pl-3">
          <button onClick={finish} className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-white active:bg-emerald-600">
            Finish
          </button>
          <ProfileButton />
        </div>
      </header>

      <div className="flex flex-col gap-3 px-3 pt-3">
        {(partners.length > 0 || partner) && (
          <PartnerPicker
            partners={partners}
            value={partner}
            logging={!!workout.logForPartner}
            onChange={(p, logForPartner) => {
              // Synced right away, so the friend isn't disturbed while they log the same workout themselves.
              void setWorkoutPartner(db, workout.id, p, { logForPartner }).then(requestSync);
            }}
          />
        )}
        {exercises?.length === 0 && (
          <p className="py-6 text-center text-muted">Add your first exercise to get started.</p>
        )}
        {routine?.notes && (
          <p aria-label="Routine notes" className="whitespace-pre-line rounded-2xl bg-surface p-3 text-sm text-note">{routine.notes}</p>
        )}
        {exercises?.map((we, i) => (
          <ExerciseBlock
            key={we.id}
            we={we}
            showRpe={showRpe}
            superset={positions[i]}
            linkedToNext={isLinkedToNext(positions.map((p) => p.group), i)}
            hasNext={i < exercises.length - 1}
            partnerLine={partnerSets?.lines.get(we.exerciseId)}
            logFor={partner && workout.logForPartner ? { name: partner.name, last: partnerSets?.sets.get(we.exerciseId) } : undefined}
          />
        ))}
        <Button onClick={() => setPicking(true)}>+ Add exercises</Button>
        <Button variant="ghost" onClick={discard} className="text-danger">Discard workout</Button>
      </div>

      {picking && (
        <ExercisePicker
          userId={workout.userId}
          onCancel={() => setPicking(false)}
          onAdd={async (ids) => {
            setPicking(false);
            await addExercises(db, workout, ids);
          }}
        />
      )}
    </main>
  );
}
