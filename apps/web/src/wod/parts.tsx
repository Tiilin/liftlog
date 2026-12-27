import { formatKg, moveAmount, type Wod, type WodMove } from "@liftlog/shared";
import type { ReactNode } from "react";

export const FIELD = "w-full rounded-xl bg-surface-2 px-3 py-3 text-base text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent";

/** "21  Thrusters  42.5 kg" */
export function MoveText({ wod, move, round }: { wod: Wod; move: WodMove; round?: number }) {
  const amount = moveAmount(wod, move, round);
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      {amount && <span className="shrink-0 font-bold tabular-nums">{amount}</span>}
      <span className="min-w-0 flex-1">{move.name}</span>
      {move.kg !== null && <span className="shrink-0 tabular-nums text-muted">{formatKg(move.kg)} kg</span>}
    </span>
  );
}

export function Stepper({ label, value, min = 0, max = 999, step = 1, onChange, children }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; children?: ReactNode }) {
  const btn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-border text-2xl font-semibold leading-none disabled:opacity-30";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <button type="button" aria-label={`Less ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} className={btn}>−</button>
      <span aria-live="polite" className="min-w-10 text-center text-lg font-bold tabular-nums">{children ?? value}</span>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} className={btn}>+</button>
    </div>
  );
}

export function Segments<T extends string>({ label, options, value, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T | null; onPick: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-surface-2 p-1 text-sm">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onPick(v)} className={`min-h-11 rounded-lg px-1 font-semibold ${v === value ? "bg-accent text-white" : "text-muted"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
