import { formatKg, type Exercise } from "@liftlog/shared";
import { useState } from "react";
import { db } from "../data/db";
import { goalDate, saveGoals, type Goal, type RisingPace } from "../data/goals";
import { lastKg, weightStep, type NextStep } from "../data/progression";
import { CheckIcon } from "../icons";
import { Sheet } from "../sheet";
import { Button } from "../ui";

export interface GoalItem {
  exercise: Pick<Exercise, "id" | "name" | "equipment" | "primaryMuscles">;
  step: NextStep;
}

export const goalMonth = (goal: Goal & { pace: RisingPace }, currentKg: number, month: "long" | "short" = "long") =>
  goalDate(goal, currentKg).toLocaleDateString("en-GB", { month, year: "numeric" });

export function GoalBar({ goal, currentKg, label = false }: { goal: Goal; currentKg: number; label?: boolean }) {
  const done = goal.pace === "keep" ? 1 : Math.min(1, Math.max(0, (currentKg - goal.startKg) / (goal.kg - goal.startKg)));
  return (
    <span className="mt-2 flex items-center gap-2 text-xs text-muted">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border"><span className="block h-full rounded-full bg-accent" style={{ width: `${done * 100}%` }} /></span>
      {label && <span className="tabular-nums">Goal {formatKg(goal.kg)} kg</span>}
    </span>
  );
}

const jumpOf = ({ exercise, step }: GoalItem) => weightStep(exercise, lastKg(step));

function firstTarget(item: GoalItem): number {
  const now = lastKg(item.step);
  const { goal } = item.step;
  if (goal && goal.pace !== "keep" && goal.kg > now) return goal.kg;
  const jump = jumpOf(item);
  return Math.max(now + jump, now + Math.round((now * 0.05) / jump) * jump);
}

/** What the goal is, for one exercise or several at once: a weight each and one pace. */
export function GoalSheet({ userId, items, onClose }: { userId: string; items: GoalItem[]; onClose: () => void }) {
  const only = items.length === 1 ? items[0]! : null;
  const [pace, setPace] = useState<Goal["pace"]>(only?.step.goal?.pace ?? "steady");
  const [targets, setTargets] = useState(() => new Map(items.map((i) => [i.exercise.id, firstTarget(i)])));
  const move = (item: GoalItem, by: 1 | -1) => setTargets(new Map(targets).set(item.exercise.id, targets.get(item.exercise.id)! + by * jumpOf(item)));

  const make = (item: GoalItem, p: Goal["pace"]): Goal => {
    const now = lastKg(item.step);
    const kg = targets.get(item.exercise.id)!;
    const old = item.step.goal;
    if (p === "keep") return { pace: p, kg: now, startKg: now, startedAt: new Date().toISOString() };
    // A new weight at the same pace keeps the plan's start.
    if (old && old.pace === p && old.kg > now) return { ...old, kg };
    return { pace: p, kg, startKg: now, startedAt: new Date().toISOString() };
  };
  const when = (item: GoalItem, p: RisingPace) => goalMonth({ ...make(item, p), pace: p }, lastKg(item.step), only ? "long" : "short");
  const title = (label: string, p: RisingPace) => (only ? `${label}: ${when(only, p)}` : label);
  const options: { pace: Goal["pace"]; title: string; text: string }[] = [
    { pace: "steady", title: title("Steady", "steady"), text: "About 10 % a year, for trained lifters." },
    { pace: "faster", title: title("Faster", "faster"), text: "About 25 % a year, if you are fairly new." },
    { pace: "keep", title: "Keep my level", text: only ? `Stay at ${formatKg(lastKg(only.step))} kg. That does you good too.` : "Stay at today's weights." },
  ];
  const stepper = (item: GoalItem, by: 1 | -1, size: string) => (
    <button
      type="button"
      aria-label={`${by > 0 ? "Higher" : "Lower"} goal${only ? "" : ` for ${item.exercise.name}`}`}
      disabled={pace === "keep" || (by < 0 && targets.get(item.exercise.id)! - jumpOf(item) <= lastKg(item.step))}
      onClick={() => move(item, by)}
      className={`${size} shrink-0 rounded-full active:bg-border disabled:opacity-40`}
    >
      {by > 0 ? "+" : "−"}
    </button>
  );

  async function save() {
    await saveGoals(db, userId, new Map(items.map((item) => [item.exercise.id, make(item, pace)])));
    onClose();
  }

  return (
    <Sheet label="Goal" title={only ? only.exercise.name : "Your goals"} onClose={onClose}>
      {only ? (
        <div className={`flex items-center justify-center gap-5 py-2 ${pace === "keep" ? "opacity-40" : ""}`}>
          {stepper(only, -1, "size-12 bg-surface-2 text-2xl")}
          <span className="min-w-36 text-center">
            <output aria-label="Goal weight" className="block text-3xl font-bold tabular-nums">{formatKg(targets.get(only.exercise.id)!)} kg</output>
            <span className="text-sm text-muted">for {only.step.need[0]!.low} reps · now {formatKg(lastKg(only.step))} kg</span>
          </span>
          {stepper(only, 1, "size-12 bg-surface-2 text-2xl")}
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-2xl bg-surface-2">
          {items.map((item) => (
            <li key={item.exercise.id} className="flex items-center gap-2 py-2.5 pl-4 pr-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.exercise.name}</span>
                <span className="block text-sm text-muted">Now {formatKg(lastKg(item.step))} kg{pace !== "keep" && ` · ${when(item, pace)}`}</span>
              </span>
              {pace !== "keep" && (
                <>
                  {stepper(item, -1, "size-10 bg-border text-xl")}
                  <output aria-label={`Goal weight for ${item.exercise.name}`} className="w-16 text-center font-bold tabular-nums">{formatKg(targets.get(item.exercise.id)!)} kg</output>
                  {stepper(item, 1, "size-10 bg-border text-xl")}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div role="radiogroup" aria-label="Pace" className="mt-3 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
        {options.map((o) => (
          <button key={o.pace} type="button" role="radio" aria-checked={pace === o.pace} onClick={() => setPace(o.pace)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-left active:bg-border">
            <span className="min-w-0 flex-1"><span className="block font-semibold">{o.title}</span><span className="block text-sm text-muted">{o.text}</span></span>
            <span className="w-5 shrink-0 text-accent">{pace === o.pace && <CheckIcon />}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-sm text-muted">The weight only goes up when your sets are ready for it, and never faster than this.</p>
      <div className="sticky bottom-0 bg-surface pb-1 pt-3">
        <Button onClick={() => void save()}>{only ? "Save goal" : `Save ${items.length} goals`}</Button>
      </div>
      {only?.step.goal && <Button variant="ghost" onClick={() => { void saveGoals(db, userId, new Map([[only.exercise.id, null]])); onClose(); }}>Remove goal</Button>}
    </Sheet>
  );
}
