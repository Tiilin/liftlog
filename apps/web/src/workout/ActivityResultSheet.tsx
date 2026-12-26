import { useState, type FormEvent } from "react";
import { formatRate, MAX_DISTANCE_KM, MAX_HOURS, type Activity, type ActivityResult } from "../data/activities";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { parseDecimal, parseInteger } from "./format";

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
  const [km, setKm] = useState(initial.distanceM ? String(Math.round(initial.distanceM) / 1000) : "");
  const [time, setTime] = useState(() => {
    const s = initial.durationSeconds;
    return { h: String(Math.floor(s / 3600)), min: String(Math.floor((s % 3600) / 60)), s: String(s % 60) };
  });
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const distance = parseDecimal(km);
  const seconds = (parseInteger(time.h) ?? 0) * 3600 + (parseInteger(time.min) ?? 0) * 60 + (parseInteger(time.s) ?? 0);
  const rate = formatRate(activity, distance === null ? null : distance * 1000, seconds);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (km.trim() && (distance === null || distance > MAX_DISTANCE_KM)) return setError("Enter the distance in kilometres, like 8.2.");
    if (seconds < 1) return setError("Enter how long it took.");
    if (seconds > MAX_HOURS * 3600) return setError("Check the hours, that is a very long time.");
    setSaving(true);
    await onSave({ distanceM: distance ? Math.round(distance * 1000) : null, durationSeconds: seconds, notes: notes.trim() || null });
  }

  return (
    <Sheet label={title} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3 px-1 pb-1">
        <h2 className="text-xl font-bold">{title}</h2>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Distance (km)
          <input
            data-autofocus
            inputMode="decimal"
            autoComplete="off"
            value={km}
            placeholder="0.0"
            onChange={(e) => { setKm(e.target.value); setError(null); }}
            className={`${FIELD} text-3xl font-semibold tabular-nums`}
          />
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
        <p aria-live="polite" aria-label={activity.rate === "pace" ? "Pace" : "Average speed"} className="flex items-baseline justify-between rounded-xl bg-surface-2 px-3 py-3">
          <span className="text-sm text-muted">{activity.rate === "pace" ? "Pace" : "Average speed"}</span>
          <span className="text-lg font-semibold tabular-nums">{rate ?? "–"}</span>
        </p>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Note (optional)
          <input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. easy pace round the lake" className={`${FIELD} text-base`} />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="submit" disabled={saving}>Save</Button>
        <button type="button" onClick={onClose} className="w-full py-2 font-semibold text-accent">{closeLabel}</button>
      </form>
    </Sheet>
  );
}
