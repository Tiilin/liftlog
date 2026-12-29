import { formatElapsed, isLinkedToNext, isTaggedFriend, supersetPositions, workoutPartners, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../data/db";
import { clearTimer } from "../data/rest";
import { workoutSteps } from "../data/progression";
import { setWorkoutPartners } from "../data/partners";
import { requestSync } from "../data/sync";
import { finishPageFacts } from "../data/finish-page";
import { dismissFinishSummary, saveFinishSummary, workoutRewards } from "../data/rewards";
import { useRewards, useShowRpe, useWeeklyGoal } from "../data/settings";
import { addExercises, countIncompleteSets, discardWorkout, finishWorkout, listWorkoutExercises } from "../data/workouts";
import { useFriendsToTag } from "../friends/store";
import { VariantBadge } from "../routines/VariantBadge";
import { AddToWorkout } from "../session/AddToWorkout";
import { KIND_TEXT, PartIcon } from "../session/parts";
import { Button, StatusBarFill } from "../ui";
import { ExerciseBlock } from "./ExerciseBlock";
import { ExercisePicker } from "./ExercisePicker";
import { PlaceChip } from "./PlaceChip";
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
  // Judged on finished workouts only, so it doesn't move while logging.
  const steps = useLiveQuery(() => workoutSteps(db, workout), [workout.id]);
  const partners = useFriendsToTag(workout.userId);
  const tagged = workoutPartners(workout);
  const friends = tagged.filter(isTaggedFriend);
  const lastTogether = usePartnerLastSets(workout, friends, exercises);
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
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 flex items-center justify-between border-b border-border bg-bg/95 px-4 py-3 backdrop-blur">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <span className="truncate">{routine?.name ?? "Workout"}</span>
            {workout.variant && <VariantBadge variant={workout.variant} />}
          </h1>
          <p className="text-sm tabular-nums text-muted" aria-label="Elapsed time">{formatElapsed(now - Date.parse(workout.startedAt))}</p>
        </div>
        <button onClick={finish} className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-white active:bg-emerald-600">
          Finish
        </button>
      </header>

      <div className="flex flex-col gap-3 px-3 pt-3">
        <PlaceChip workout={workout} />
        {(partners.length > 0 || tagged.length > 0) && (
          <PartnerPicker
            partners={partners}
            value={tagged}
            onChange={(p) => {
              // Synced right away, so a friend isn't disturbed while they log the same workout themselves.
              void setWorkoutPartners(db, workout.id, p).then(requestSync);
            }}
          />
        )}
        {exercises?.length === 0 && (
          <p className="py-6 text-center text-muted">Add exercises, or a part such as a circuit.</p>
        )}
        {routine?.notes && (
          <p aria-label="Routine notes" className="whitespace-pre-line rounded-2xl bg-surface p-3 text-sm text-note">{routine.notes}</p>
        )}
        {/* Without a routine the exercises are a strength part, looking the same before and after something else is added. */}
        {!workout.routineId && !!exercises?.length && (
          <h2 className="flex items-center gap-3 px-1 pt-1 text-xl font-bold"><PartIcon kind="strength" />{KIND_TEXT.strength.label}</h2>
        )}
        {/* Once the suggestions are known, so nothing moves when they arrive. */}
        {steps && exercises?.map((we, i) => (
          <ExerciseBlock
            key={we.id}
            we={we}
            showRpe={showRpe}
            superset={positions[i]}
            linkedToNext={isLinkedToNext(positions.map((p) => p.group), i)}
            hasNext={i < exercises.length - 1}
            step={steps.get(we.exerciseId) ?? null}
            friends={friends.map((f) => ({ ...f, last: lastTogether?.get(f.userId)?.sets.get(we.exerciseId), line: lastTogether?.get(f.userId)?.lines.get(we.exerciseId) }))}
          />
        ))}
        <Button onClick={() => setPicking(true)}>+ Add exercises</Button>
        <AddToWorkout workout={workout} exerciseIds={(exercises ?? []).map((e) => e.exerciseId)} />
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
