import { useState, type FormEvent } from "react";
import { formatDistance, formatRate, inMetres, MAX_DISTANCE_KM, MAX_HOURS, poolEntry, rateLabel, type Activity, type ActivityResult, type PoolEntry } from "../data/activities";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { parseDecimal, parseInteger } from "./format";

/** No swim is this long: catches kilometres typed with too many zeros. */
const MAX_SWIM_KM = 100;
const FIELD = "w-full rounded-xl bg-surface-2 px-3 py-3 text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent";

/** Distance, time and a note: after stopping the clock, and to correct a saved activity. */
export function ActivityResultSheet({
  activity,
  title,
  initial,
  onSave,
  onClose,
  closeLabel,
}: {
  activity: Activity;
  title: string;
  initial: ActivityResult;
  onSave: (r: ActivityResult) => Promise<void>;
  onClose: () => void;
  closeLabel: string;
}) {
  const metres = inMetres(activity);
  const inPool = activity.slug === "Swimming_Pool";
  const pool = poolEntry.use();
  const byLengths = inPool && pool.by === "lengths";
  /** Metres per unit typed in: a kilometre, a metre or a length of the pool. */
  const unitM = byLengths ? pool.poolM : metres ? 1 : 1000;
  // What was typed, or the saved distance in the unit chosen now.
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? (initial.distanceM ? String(Math.round((initial.distanceM / unitM) * 1000) / 1000) : "");
  const [time, setTime] = useState(() => {
    const s = initial.durationSeconds;
    return { h: String(Math.floor(s / 3600)), min: String(Math.floor((s % 3600) / 60)), s: String(s % 60) };
  });
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const entered = parseDecimal(value);
  const distanceM = entered === null ? null : Math.round(entered * unitM);
  const seconds = (parseInteger(time.h) ?? 0) * 3600 + (parseInteger(time.min) ?? 0) * 60 + (parseInteger(time.s) ?? 0);
  const rate = formatRate(activity, distanceM, seconds);

  /** Keeps the distance when the unit changes: 1,000 m becomes 40 lengths. */
  function choosePool(next: PoolEntry) {
    const nextM = next.by === "lengths" ? next.poolM : 1;
    // A new pool length keeps the lengths counted; switching between metres and lengths keeps the metres.
    if (next.by !== pool.by && distanceM) setTyped(String(Math.round((distanceM / nextM) * 100) / 100));
    else setTyped(value);
    setError(null);
    void poolEntry.set(next);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (value.trim() && (distanceM === null || distanceM > (metres ? MAX_SWIM_KM : MAX_DISTANCE_KM) * 1000)) {
      return setError(byLengths ? "Enter the number of lengths, like 40." : metres ? "Enter the distance in metres, like 1500." : "Enter the distance in kilometres, like 8.2.");
    }
    if (seconds < 1) return setError("Enter how long it took.");
    if (seconds > MAX_HOURS * 3600) return setError("Check the hours, that is a very long time.");
    setSaving(true);
    await onSave({ distanceM: distanceM || null, durationSeconds: seconds, notes: notes.trim() || null });
  }

  return (
    <Sheet label={title} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3 px-1 pb-1">
        <h2 className="text-xl font-bold">{title}</h2>
        {inPool && (
          <Choice label="Count in" options={[["metres", "Metres"], ["lengths", "Lengths"]]} value={pool.by} onPick={(by) => choosePool({ ...pool, by })} />
        )}
        {byLengths && (
          <Choice label="Pool length" options={[[25, "25 m pool"], [50, "50 m pool"]]} value={pool.poolM} onPick={(poolM) => choosePool({ ...pool, poolM })} />
        )}
        <label className="flex flex-col gap-1 text-sm text-muted">
          {byLengths ? "Lengths" : `Distance (${metres ? "m" : "km"})`}
          <input
            data-autofocus
            inputMode={metres ? "numeric" : "decimal"}
            autoComplete="off"
            value={value}
            placeholder={metres ? "0" : "0.0"}
            onChange={(e) => { setTyped(e.target.value); setError(null); }}
            className={`${FIELD} text-3xl font-semibold tabular-nums`}
          />
          {byLengths && <span aria-live="polite" className="tabular-nums">{distanceM ? `= ${formatDistance(activity, distanceM)}` : `${pool.poolM} m each`}</span>}
        </label>
        <fieldset>
          <legend className="mb-1 text-sm text-muted">Time</legend>
          <div className="grid grid-cols-3 gap-2">
            {([["h", "Hours", "h"], ["min", "Minutes", "min"], ["s", "Seconds", "s"]] as const).map(([key, name, unit]) => (
              <span key={key} className="relative">
                <input
                  aria-label={name}
                  inputMode="numeric"
                  autoComplete="off"
                  value={time[key]}
                  onChange={(e) => { setTime((t) => ({ ...t, [key]: e.target.value })); setError(null); }}
                  onFocus={(e) => e.target.select()}
                  className={`${FIELD} pr-11 text-xl font-semibold tabular-nums`}
                />
                <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
              </span>
            ))}
          </div>
        </fieldset>
        <p aria-live="polite" aria-label={rateLabel(activity)} className="flex items-baseline justify-between rounded-xl bg-surface-2 px-3 py-3">
          <span className="text-sm text-muted">{rateLabel(activity)}</span>
          <span className="text-lg font-semibold tabular-nums">{rate ?? "–"}</span>
        </p>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Note (optional)
          <input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder={metres ? "e.g. mostly breaststroke" : "e.g. easy pace round the lake"} className={`${FIELD} text-base`} />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="submit" disabled={saving}>Save</Button>
        <button type="button" onClick={onClose} className="w-full py-2 font-semibold text-accent">{closeLabel}</button>
      </form>
    </Sheet>
  );
}

function Choice<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onPick(v)} className={`min-h-11 rounded-lg font-semibold ${v === value ? "bg-surface text-fg" : "text-muted"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
