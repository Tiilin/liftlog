import { formatKg, type WorkoutSet } from "@liftlog/shared";
import { adjustment, maxFrom, rpeOf, type HeavyPlan, type HeavySuggestion } from "../data/heavy-plan";
import { db } from "../data/db";
import { updateSet } from "../data/workouts";

const reps = (n: number) => `${n} ${n === 1 ? "rep" : "reps"}`;

/** Above the heavy set: what it is, and why it is that weight. */
export function HeavyHeading({ plan, suggestion, done }: { plan: HeavyPlan; suggestion: HeavySuggestion | null; done: boolean }) {
  return (
    <div className="px-1 pt-3">
      <h4 className="font-semibold">Heavy set</h4>
      <p className="text-sm text-muted">Stop when you have about {reps(plan.left)} left.{!done && ` ${suggestion ? suggestion.why : "Work up to it, a little heavier each time."}`}</p>
    </div>
  );
}

/** Above the back-off sets: where their weight comes from. */
export function BackOffHeading({ plan, top }: { plan: HeavyPlan; top: WorkoutSet | undefined }) {
  const by = top?.completedAt ? adjustment(plan, top) : 0;
  const share = `${Math.round(plan.back.share * 100)} % of the heavy set`;
  return (
    <div className="px-1 pt-3">
      <h4 className="font-semibold">Back-off sets</h4>
      <p aria-live="polite" className="text-sm text-muted">
        {!top?.completedAt ? `${share}. The weight is set when that one is done.` : by === 0 ? `${share}, ${formatKg(top.weightKg)} kg.` : `${share}, and ${Math.abs(by)} % ${by < 0 ? "less because it was harder" : "more because it was easier"} than planned.`}
      </p>
    </div>
  );
}

/** Asked once the heavy set is done. Kept as RPE, which is 10 minus the reps left. */
export function EffortAsk({ set }: { set: WorkoutSet }) {
  const left = set.rpe == null ? null : 10 - set.rpe;
  const max = left === null ? null : maxFrom(set);
  return (
    <div className="my-1 rounded-xl bg-surface-2 p-3">
      <p id={`left-${set.id}`} className="font-semibold">How many more could you have done?</p>
      <div role="radiogroup" aria-labelledby={`left-${set.id}`} className="mt-2 grid grid-cols-5 gap-1.5">
        {[0, 1, 2, 3, 4].map((n) => {
          const on = left !== null && (n === 4 ? left >= 4 : Math.floor(left) === n);
          return <button key={n} type="button" role="radio" aria-checked={on} onClick={() => void updateSet(db, set.id, { rpe: on ? null : rpeOf(n) })} className={`min-h-11 rounded-lg text-lg font-semibold tabular-nums ${on ? "bg-accent text-white" : "bg-border"}`}>{n === 4 ? "4+" : n}</button>;
        })}
      </div>
      <p className="mt-2 min-h-5 text-sm tabular-nums text-muted">{max !== null ? `Your max today is around ${formatKg(Math.round(max / 2.5) * 2.5)} kg.` : "A guess is fine."}</p>
    </div>
  );
}
