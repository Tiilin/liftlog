import { formatKg, type Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { goalSteps, lastKg, useProgression } from "../data/progression";
import { currentGoal } from "../data/goal-plan";
import { goalDistance } from "../data/goal-week";
import { useToday } from "../data/today";
import { useTrainingProfile } from "../data/training-profile";
import { CheckIcon, ChevronRight, DumbbellIcon, RunIcon } from "../icons";
import { navigate } from "../router";
import { MeetRow } from "./MeetPage";
import { liftPlanNow } from "../data/block-plan";
import { GoalRow } from "./GoalPage";
import { dayText } from "./GoalWay";
import { ExerciseThumb } from "../library/ExerciseImage";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { GoalBar, goalMonth, GoalSheet, type GoalItem } from "./GoalSheet";

type Item = GoalItem & { exercise: Exercise };

/** Goals on the Profile: how far along each is, and setting new ones for one or several exercises. */
export function GoalsSection({ userId }: { userId: string }) {
  const on = useProgression();
  const items = useLiveQuery(async () => {
    const steps = [...(await goalSteps(db, userId))];
    const exercises = await db.exercises.bulkGet(steps.map(([id]) => id));
    return steps.flatMap(([, step], i): Item[] => (exercises[i] ? [{ exercise: exercises[i], step }] : [])).sort((a, b) => a.exercise.name.localeCompare(b.exercise.name));
  }, [userId]);
  const today = useToday();
  const profile = useTrainingProfile(userId);
  const [kinds, setKinds] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<Item[] | null>(null);
  if (!items || profile === undefined) return null;
  const set = on ? items.filter((i) => i.step.goal) : [];
  const free = on ? items.filter((i) => !i.step.goal) : [];
  const current = currentGoal(profile, today);
  const races = [...(profile?.goals ?? [])].sort((a, b) => Number(!!a.result) - Number(!!b.result) || Number(b.id === current?.id) - Number(a.id === current?.id) || a.date.localeCompare(b.date));
  const lift = profile ? liftPlanNow(profile, today) : null;
  const meets = [...(profile?.meets ?? [])].sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.date.localeCompare(b.date));
  const newGoal = () => (free.length ? setKinds(true) : navigate("/goals/new/sport"));

  return (
    <section aria-label="Goals">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-bold">Goals</h2>
        {(set.length > 0 || races.length > 0 || meets.length > 0) && <button onClick={newGoal} className="text-sm font-semibold text-accent">Set a goal</button>}
      </div>
      {races.length > 0 && (
        <ul aria-label="Races and distances" className="mb-3 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {races.map((g) => <li key={g.id}><GoalRow goal={g} today={today} note={g.result ? goalDistance(g) : !lift?.meet && g.id === current?.id ? `Your plan is for this · ${dayText(g.date)}` : `Waiting · ${dayText(g.date)}`} /></li>)}
        </ul>
      )}
      {meets.length > 0 && (
        <ul aria-label="Meets" className="mb-3 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {meets.map((m) => <li key={m.id}><MeetRow meet={m} today={today} plan={lift?.meet?.id === m.id ? lift : null} /></li>)}
        </ul>
      )}
      {set.length === 0 && races.length === 0 && meets.length === 0 ? (
        <div className="rounded-2xl bg-surface p-5 text-center text-muted">
          <p>Something to train for: a race, a distance, or a weight you want to lift.</p>
          <Button onClick={newGoal} className="mt-4">Set a goal</Button>
        </div>
      ) : set.length > 0 && (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
          {set.map((item) => {
            const goal = item.step.goal!;
            const now = lastKg(item.step);
            const text = goal.pace === "keep" ? "Keeping your level" : now >= goal.kg ? "Goal reached" : `Around ${goalMonth({ ...goal, pace: goal.pace }, now)}`;
            return (
              <li key={item.exercise.id}>
                <button onClick={() => setEditing([item])} aria-haspopup="dialog" className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                  <ExerciseThumb exercise={item.exercise} name={item.exercise.name} className="size-11" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.exercise.name}</span>
                    <span className="flex justify-between gap-2 text-sm text-muted">
                      <span>{text}</span>
                      <span className="shrink-0 tabular-nums">{goal.pace === "keep" ? `${formatKg(goal.kg)} kg` : `${formatKg(now)} / ${formatKg(goal.kg)} kg`}</span>
                    </span>
                    {goal.pace !== "keep" && <GoalBar goal={goal} currentKg={now} />}
                  </span>
                  <span className="shrink-0 text-muted"><ChevronRight /></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {kinds && (
        <Sheet label="New goal" title="What kind of goal?" onClose={() => setKinds(false)}>
          <div className="flex flex-col gap-2.5 pb-1">
            {([["A race, a distance or a meet", "On a day, with a plan that builds up to it", <RunIcon key="r" />, () => navigate("/goals/new/sport")], ["A weight in an exercise", "Get stronger at a pace that lasts", <DumbbellIcon key="d" />, () => { setKinds(false); setChoosing(true); }]] as const).map(([title, about, icon, run]) => (
              <button key={title} onClick={run} className="flex min-h-18 items-center gap-3.5 rounded-2xl bg-surface-2 px-4 py-3.5 text-left active:bg-border">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">{icon}</span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-sm text-muted">{about}</span></span>
                <span className="text-muted"><ChevronRight /></span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {choosing && <ChooseExercises items={free} onClose={() => setChoosing(false)} onNext={(picked) => { setChoosing(false); setEditing(picked); }} />}
      {editing && <GoalSheet userId={userId} items={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function ChooseExercises({ items, onClose, onNext }: { items: Item[]; onClose: () => void; onNext: (picked: Item[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return (
    <Sheet label="Set a goal" title="Set a goal" onClose={onClose}>
      <p className="px-1 text-muted">Choose one or more exercises from your routines.</p>
      <ul aria-label="Exercises" className="mt-3 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {items.map(({ exercise, step }) => {
          const on = picked.includes(exercise.id);
          return (
            <li key={exercise.id}>
              <button type="button" aria-pressed={on} onClick={() => toggle(exercise.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-border">
                <ExerciseThumb exercise={exercise} name={exercise.name} className="size-10" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{exercise.name}</span>
                  <span className="block text-sm text-muted">Now {formatKg(lastKg(step))} kg</span>
                </span>
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full [&>svg]:size-4 ${on ? "bg-accent text-white" : "border-2 border-border"}`}>{on && <CheckIcon />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-0 bg-surface pb-1 pt-3">
        <Button disabled={!picked.length} onClick={() => onNext(items.filter((i) => picked.includes(i.exercise.id)))}>{picked.length > 1 ? `Continue with ${picked.length} exercises` : "Continue"}</Button>
      </div>
    </Sheet>
  );
}
