import type { TargetSet } from "@liftlog/shared";
import type { ReactNode } from "react";
import { heavyPlanOf, heavySets, type HeavyPlan } from "../data/heavy-plan";
import { SWITCH } from "../ui";
import { Stepper } from "../wod/parts";

const Line = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex min-h-14 items-center justify-between gap-3 py-1.5"><span>{label}</span>{children}</div>;

/** The plan of an exercise with a heavy set. It has no weights: they are found on the day. */
export function HeavyEditor({ name, sets, onChange }: { name: string; sets: TargetSet[]; onChange: (sets: TargetSet[]) => void }) {
  const plan = heavyPlanOf(sets)!;
  const put = (patch: Partial<HeavyPlan>) => onChange(heavySets({ ...plan, ...patch }));
  const back = (patch: Partial<HeavyPlan["back"]>) => put({ back: { ...plan.back, ...patch } });
  const share = Math.round(plan.back.share * 100);
  const head = "pt-2 text-xs font-semibold uppercase tracking-wide text-muted";
  return (
    <div role="group" aria-label={`${name} heavy set`} className="px-1">
      <h4 className={head}>Heavy set</h4>
      <Line label="Reps"><Stepper label="Reps in the heavy set" value={plan.reps} min={1} max={8} onChange={(reps) => put({ reps })} /></Line>
      <Line label="Reps left after it"><Stepper label="Reps left" value={plan.left} max={5} onChange={(left) => put({ left })} /></Line>
      <h4 className={head}>Back-off sets</h4>
      <Line label="Sets"><Stepper label="Back-off sets" value={plan.back.sets} max={8} onChange={(n) => back({ sets: n })} /></Line>
      {plan.back.sets > 0 && <Line label="Reps"><Stepper label="Back-off reps" value={plan.back.reps} min={1} max={15} onChange={(reps) => back({ reps })} /></Line>}
      {plan.back.sets > 0 && <Line label="Of the heavy weight"><Stepper label="Share of the heavy set" value={share} min={50} max={100} step={5} onChange={(n) => back({ share: n / 100 })}>{share} %</Stepper></Line>}
      <Line label="Warm-up sets">
        <input type="checkbox" role="switch" aria-label="Warm-up sets" checked={plan.warmups} onChange={(e) => put({ warmups: e.target.checked })} className={SWITCH} />
      </Line>
      <p className="pb-1 text-sm text-muted">The weights are worked out on the day, from what you have lifted and how the heavy set went.</p>
    </div>
  );
}
