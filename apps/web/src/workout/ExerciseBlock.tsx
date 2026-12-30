import { partnerFields, partnerPrefill, setAsPartner, TRACKING_TYPES, type PartnerSet, type SupersetPosition, type TrackingType, type WorkoutExercise, type WorkoutSet } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { getWorkoutRest, setWorkoutRest } from "../data/rest";
import { exerciseBests, rewardsFor } from "../data/rewards";
import { previousForWorkout } from "../data/routines";
import { prefill } from "../data/prefill";
import { skipStep, useProgression, type NextStep } from "../data/progression";
import { heavyPlanOf, suggestHeavy } from "../data/heavy-plan";
import { heavyBasis, heavyListFor } from "../data/heavy-set";
import { usePlateCalculator, useRewards } from "../data/settings";
import { effectiveTracking, setTracking, TRACKING_LABEL, useTrackingOverrides } from "../data/tracking";
import { addSet, deleteSet, listSets, removeExercise, restoreSet, toggleWorkoutSuperset, updateExerciseNotes } from "../data/workouts";
import { ExerciseThumb } from "../library/ExerciseImage";
import { ExerciseControls, RestChip } from "./ExerciseControls";
import { hasNews, LastTimeLine, NextStepLine, NextStepSheets } from "./NextStep";
import { navigate } from "../router";
import { SheetSelect } from "../sheet";
import { HandshakeIcon, LinkIcon, TargetIcon, TrashIcon, UnlinkIcon } from "../icons";
import { BackOffHeading, EffortAsk, HeavyHeading } from "./HeavySet";
import { DeletedSet } from "./DeletedSet";
import { gridCols, SetRow } from "./SetRow";

const heaviestOf = (sets: WorkoutSet[]) => sets.filter((s) => s.setType !== "warmup").sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0))[0];

export interface ExerciseFriend {
  userId: string;
  name: string;
  /** Log their sets too (issue #111). */
  log: boolean;
  /** Their sets of this exercise from last time together. */
  last?: PartnerSet[];
  /** The same as text: "Anna last time: 3 × 8 @ 60 kg" (issue #82). */
  line?: string;
}

export function ExerciseBlock({
  we,
  showRpe,
  superset,
  linkedToNext = false,
  hasNext = false,
  friends = [],
  step,
}: {
  we: WorkoutExercise;
  showRpe: boolean;
  superset?: SupersetPosition;
  linkedToNext?: boolean;
  hasNext?: boolean;
  /** Friends tagged on the workout (training together). */
  friends?: ExerciseFriend[];
  /** What to aim for today. Null when there is nothing to suggest. */
  step: NextStep | null;
}) {
  const exercise = useLiveQuery(() => db.exercises.get(we.exerciseId), [we.exerciseId]);
  const sets = useLiveQuery(() => listSets(db, we.id), [we.id]);
  const previous = useLiveQuery(async () => {
    const w = await db.workouts.get(we.workoutId);
    return w ? previousForWorkout(db, w, we.exerciseId, we.partId) : [];
  }, [we.id]);
  const rest = useLiveQuery(() => getWorkoutRest(db, we), [we.id, we.workoutId, we.exerciseId]);
  const overrides = useTrackingOverrides(db, we.userId);
  const tracking = effectiveTracking(exercise, overrides);
  const rewardsOn = useRewards();
  const progressionOn = useProgression();
  const skipped = useLiveQuery(() => skipStep(we.id).get(db), [we.id]);
  const platesOn = usePlateCalculator();
  const [aiming, setAiming] = useState(false);
  /** Sets deleted just now, which can be undone for a few seconds. */
  const [deleted, setDeleted] = useState<{ set: WorkoutSet; label: string }[]>([]);
  // All-time bests from finished workouts only (local Dexie, no network); the active workout isn't finished.
  const bests = useLiveQuery(
    () => (rewardsOn && exercise ? exerciseBests(db, we.userId, we.exerciseId, tracking) : undefined),
    [rewardsOn, !!exercise, we.userId, we.exerciseId, tracking],
  );
  const heavyList = useLiveQuery(() => heavyListFor(db, we), [we.id]);
  const plan = heavyList && tracking === "weight_reps" ? heavyPlanOf(heavyList) : null;
  const basis = useLiveQuery(async () => {
    const list = await heavyListFor(db, we);
    if (!list) return null;
    const w = await db.workouts.get(we.workoutId);
    return heavyBasis(db, we.userId, we.exerciseId, heavyPlanOf(list)!, w?.routineId ?? null);
  }, [we.id]);
  // Not before the numbers are known: ✓ on an empty set logs what its fields stand for.
  if (!sets || !previous || skipped === undefined || heavyList === undefined || basis === undefined) return null;
  const suggestion = plan && basis ? suggestHeavy(plan, basis) : null;
  const top = plan ? sets.find((s) => s.setType !== "warmup") : undefined;
  const backOff = plan ? sets.filter((s) => s.setType !== "warmup")[1] : undefined;
  const rewards = rewardsOn && bests ? rewardsFor(sets, plan ? sets.map((s) => (s === top ? heaviestOf(previous) : undefined)) : previous, tracking, bests) : undefined;
  const goal = progressionOn && !plan ? step : null;
  const fill = prefill({ sets, previous, goal: skipped ? null : goal, heavy: plan ? { list: heavyList!, kg: suggestion?.kg ?? null, weights: basis!.weights } : null });
  const heads = [
    (tracking === "weight_reps" || tracking === "weight_distance") && "kg",
    tracking === "distance_duration" && "km",
    tracking === "weight_distance" && "m",
    (tracking === "weight_reps" || tracking === "reps_only") && "Reps",
    (tracking === "duration" || tracking === "distance_duration") && "Time",
    showRpe && "RPE",
  ].filter(Boolean) as string[];

  // Time and distance are the same for everyone, so those exercises have no lines for friends.
  const logged = partnerFields(tracking).length ? friends.filter((f) => f.log) : [];
  const theirs = logged.map((f) => {
    const own = sets.map((s) => setAsPartner(s, f.userId));
    return { userId: f.userId, name: f.name, own, prefill: partnerPrefill(own, f.last, fill?.map((x) => x!)) };
  });

  // With one weight for all sets the plates are the same too: one button is enough.
  const weightAt = (i: number) => sets[i]?.weightKg ?? fill?.[i]?.weightKg;
  // Number normal sets 1, 2, 3… (warm-ups etc. show a letter instead).
  let n = 0;
  const labels = sets.map((s) => (s.setType === "warmup" ? "W" : String(++n)));

  const undoable = deleted.filter((d) => !sets.some((s) => s.id === d.set.id));
  const removeSet = (set: WorkoutSet, label: string) => {
    setDeleted((d) => [...d.filter((x) => x.set.id !== set.id), { set, label: set.setType === "warmup" ? "Warm-up" : `Set ${label}` }]);
    void deleteSet(db, set.id);
  };
  /** The deleted sets that were between two positions. */
  const deletedBetween = (after: number, before: number) =>
    undoable
      .filter((d) => d.set.position >= after && d.set.position < before)
      .sort((a, b) => a.set.position - b.set.position)
      .map((d) => <DeletedSet key={d.set.id} label={d.label} onUndo={() => void restoreSet(db, d.set.id)} onGone={() => setDeleted((all) => all.filter((x) => x !== d))} />);

  return (
    <section aria-label={exercise?.name ?? "Exercise"} className={`rounded-2xl bg-surface p-3 ${superset?.group ? "border-l-4 border-violet-500" : ""}`}>
      {superset?.letter && (
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-violet-400">
          Superset {superset.letter}
          {!superset.last && <span className="ml-1 font-normal normal-case text-muted">· next exercise, no rest</span>}
        </p>
      )}
      <header className="mb-2 flex items-center justify-between gap-2">
        <button onClick={() => navigate(`/exercises/${we.exerciseId}`)} className="flex min-w-0 items-center gap-3 text-left">
          <ExerciseThumb exercise={exercise} name={exercise?.name} className="h-11 w-11" />
          <span className="min-w-0 truncate text-lg font-semibold text-accent">{exercise?.name ?? "…"}</span>
        </button>
        <SheetSelect
          label={`${exercise?.name ?? "Exercise"} options`}
          title={exercise?.name}
          sections={[
            { title: "Log as", items: TRACKING_TYPES.map((t) => ({ value: `track:${t}`, label: TRACKING_LABEL[t], checked: t === tracking })) },
            {
              items: [
                ...(goal ? [{ value: "aim", label: "Today's goal", icon: <TargetIcon size={20} /> }] : []),
                ...(hasNext ? [{ value: "superset", label: linkedToNext ? "Unlink superset with next" : "Superset with next", icon: linkedToNext ? <UnlinkIcon /> : <LinkIcon size={20} strokeWidth={2} /> }] : []),
                { value: "remove", label: "Remove exercise", icon: <TrashIcon />, destructive: true },
              ],
            },
          ]}
          onSelect={(v) => {
            if (v === "remove") void removeExercise(db, we.id);
            else if (v === "aim") setAiming(true);
            else if (v === "superset") void toggleWorkoutSuperset(db, we.id);
            else if (v.startsWith("track:")) {
              const t = v.slice(6) as TrackingType;
              void setTracking(db, we.userId, we.exerciseId, t === exercise?.trackingType ? null : t);
            }
          }}
          className="shrink-0 rounded-lg px-2 text-xl text-muted active:bg-surface-2"
        >
          <span aria-hidden="true">⋯</span>
        </SheetSelect>
      </header>
      <ExerciseControls name={exercise?.name ?? "Exercise"} notes={we.notes ?? ""} onNotesCommit={(v) => void updateExerciseNotes(db, we.id, v)} className="mb-2">
        <RestChip name={exercise?.name ?? "Exercise"} seconds={rest} onChange={(sec) => void setWorkoutRest(db, we, sec ?? 0)} />
      </ExerciseControls>
      {friends.map((f) => f.line && !logged.includes(f) && (
          <p key={f.userId} aria-label="Friend's last sets" className="mb-2 flex items-start gap-1.5 px-1 text-sm text-muted">
            <span className="mt-0.5 shrink-0"><HandshakeIcon size={16} strokeWidth={2} /></span>
            <span className="tabular-nums">{f.line}</span>
          </p>
      ))}
      {superset?.group && !superset.last && <p className="mb-2 text-xs text-muted">Rest after the last exercise in the superset</p>}

      {goal && exercise && hasNews(goal) && <NextStepLine name={exercise.name} step={goal} skipped={skipped} onOpen={() => setAiming(true)} />}
      {aiming && goal && exercise && <NextStepSheets userId={we.userId} exercise={exercise} step={goal} skipped={skipped} onSkip={(v) => void skipStep(we.id).set(v, db)} onClose={() => setAiming(false)} />}
      {progressionOn && step === null && <LastTimeLine sets={previous} tracking={tracking} />}

      <div role="table" aria-label={`${exercise?.name ?? "Exercise"} sets`} className="flex flex-col gap-1">
        <div role="row" className="grid gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted" style={{ gridTemplateColumns: gridCols(tracking, showRpe) }}>
          <span className="text-center">Set</span>
          <span>{!progressionOn && "Previous"}</span>
          {heads.map((h) => <span key={h} className="text-center">{h}</span>)}
          <span className="text-right">✓</span>
        </div>
        {/* One list, so a line with Undo keeps its time when the set after it is deleted too. */}
        {[
          ...sets.flatMap((s, i) => [
            ...deletedBetween(sets[i - 1]?.position ?? -Infinity, s.position),
            ...(plan && s === top ? [<HeavyHeading key="heavy" plan={plan} suggestion={suggestion} done={!!s.completedAt} />] : []),
            ...(plan && s === backOff ? [<BackOffHeading key="back-off" plan={plan} top={top} />] : []),
            <SetRow key={s.id} set={s} workoutId={we.workoutId} exerciseId={we.exerciseId} label={labels[i]!} previous={progressionOn ? null : previous?.[i]} fill={fill?.[i]} tracking={tracking} showRpe={showRpe} restAfter={(!superset?.group || superset.last) && !(plan && s.setType === "warmup")} barbell={platesOn && exercise?.equipment === "barbell" && (!progressionOn || i === 0 || weightAt(i) !== weightAt(i - 1))} reward={rewards?.get(s.id)} partners={theirs.map((t) => ({ userId: t.userId, name: t.name, entered: t.own[i]!, prefill: t.prefill.get(s.id)! }))} onDelete={() => removeSet(s, labels[i]!)} />,
            ...(plan && s === top && s.completedAt ? [<EffortAsk key="effort" set={s} />] : []),
          ]),
          ...deletedBetween(sets.at(-1)?.position ?? -Infinity, Infinity),
        ]}
      </div>
      <button onClick={() => addSet(db, we)} className="mt-2 w-full rounded-lg bg-surface-2 py-2 text-sm font-semibold active:bg-border">
        + Add set
      </button>
    </section>
  );
}
