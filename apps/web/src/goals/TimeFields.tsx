import { parseInteger } from "../workout/format";

export interface Typed { h: string; min: string; s: string }
export const typed = (seconds: number | null): Typed => (seconds ? { h: String(Math.floor(seconds / 3600)), min: String(Math.floor((seconds % 3600) / 60)), s: String(seconds % 60) } : { h: "", min: "", s: "" });
export const secondsOf = (t: Typed) => (parseInteger(t.h) ?? 0) * 3600 + (parseInteger(t.min) ?? 0) * 60 + (parseInteger(t.s) ?? 0);

export function TimeFields({ value, onChange }: { value: Typed; onChange: (t: Typed) => void }) {
  return (
    <div role="group" aria-label="Time" className="grid grid-cols-3 gap-2">
      {([["h", "Hours", "h"], ["min", "Minutes", "min"], ["s", "Seconds", "s"]] as const).map(([key, name, unit]) => (
        <span key={key} className="relative">
          <input aria-label={name} inputMode="numeric" autoComplete="off" placeholder="0" value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} onFocus={(e) => e.target.select()} className="w-full rounded-xl bg-surface-2 px-3 py-3 pr-11 text-xl font-semibold tabular-nums text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent" />
          <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
        </span>
      ))}
    </div>
  );
}
