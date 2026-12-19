import type { BodyWeight } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type FormEvent } from "react";
import {
  addBodyWeight,
  bodyWeightChange,
  bodyWeightPoints,
  deleteBodyWeight,
  formatKg,
  listBodyWeights,
  localDay,
  measuredAtFor,
  parseBodyWeight,
  updateBodyWeight,
  type BodyWeightRange,
} from "../data/body-weight";
import { db } from "../data/db";
import { requestSync } from "../data/sync";
import { ProgressChart } from "../history/ProgressChart";
import { ChartIcon } from "../icons";
import { Button } from "../ui";
import { PageHeader } from "./PageHeader";
import { confirmDialog } from "../dialog";

const RANGES: { id: BodyWeightRange; label: string; empty: string }[] = [
  { id: "week", label: "Week", empty: "the last 7 days" },
  { id: "month", label: "Month", empty: "the last 30 days" },
  { id: "year", label: "Year", empty: "the last year" },
];

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${formatKg(Math.abs(v))}`;

/** Profile → Body weight (issue #4): log weigh-ins, see the trend, edit or delete entries. */
export function BodyWeightPage({ userId }: { userId: string }) {
  const entries = useLiveQuery(() => listBodyWeights(db, userId), [userId]);
  const [range, setRange] = useState<BodyWeightRange>(() => (sessionStorage.getItem("bodyWeight.range") as BodyWeightRange | null) ?? "month");
  // null = closed, "new" = add, otherwise the entry being edited.
  const [editing, setEditing] = useState<"new" | BodyWeight | null>(null);

  if (!entries) return null;
  const points = bodyWeightPoints(entries, range);
  const change = bodyWeightChange(points);
  const latest = entries[0];
  const rangeInfo = RANGES.find((r) => r.id === range)!;

  function pick(r: BodyWeightRange) {
    sessionStorage.setItem("bodyWeight.range", r);
    setRange(r);
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title="Body weight" />

      {latest ? (
        <section aria-label="Latest weigh-in" className="flex items-end justify-between gap-3">
          <div>
            <p className="text-4xl font-bold tabular-nums">{formatKg(latest.weightKg)}</p>
            <p className="text-sm text-muted">{fmtDate(latest.measuredAt)}</p>
          </div>
          {change !== null && (
            <p className="text-right text-sm text-muted">
              <span className="block text-lg font-semibold tabular-nums text-fg">{signed(change)}</span>
              in {rangeInfo.empty.replace("the ", "")}
            </p>
          )}
        </section>
      ) : (
        <section className="rounded-2xl bg-surface p-6 text-center text-muted">
          <p>Log your weight now and then to see how it changes over time.</p>
        </section>
      )}

      <Button onClick={() => setEditing("new")}>Log weight</Button>

      {entries.length > 0 && (
        <>
          <section aria-label="Body weight chart" className="rounded-2xl bg-surface p-4">
            {points.length > 0 ? (
              <ProgressChart
                key={range}
                points={points}
                format={formatKg}
                axisFormat={(v) => v.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                label="Body weight"
                noun={range === "year" ? ["week", "weeks"] : ["day", "days"]}
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-10 text-muted">
                <ChartIcon />
                <p>No weigh-ins in {rangeInfo.empty}</p>
              </div>
            )}
          </section>
          <div role="radiogroup" aria-label="Chart range" className="-mt-2 flex gap-2">
            {RANGES.map((r) => (
              <button
                key={r.id}
                role="radio"
                aria-checked={range === r.id}
                onClick={() => pick(r.id)}
                className={`rounded-full px-4 py-2 font-medium ${range === r.id ? "bg-accent text-white" : "bg-surface text-fg"}`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <section aria-label="Weigh-ins">
            <h2 className="mb-2 text-xl font-bold">Weigh-ins</h2>
            <ul aria-label="Weigh-ins" className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
              {entries.map((e) => (
                <li key={e.id}>
                  <button onClick={() => setEditing(e)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-surface-2">
                    <span className="min-w-0">
                      <span className="block">{fmtDate(e.measuredAt)}</span>
                      {e.notes && <span className="block truncate text-sm text-muted">{e.notes}</span>}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatKg(e.weightKg)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {editing && (
        <WeighInSheet
          userId={userId}
          entry={editing === "new" ? null : editing}
          lastKg={latest?.weightKg ?? null}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}

/** Add or edit one weigh-in. A new one defaults to today with the last weight prefilled. */
function WeighInSheet({ userId, entry, lastKg, onClose }: { userId: string; entry: BodyWeight | null; lastKg: number | null; onClose: () => void }) {
  const today = localDay(new Date());
  const [weight, setWeight] = useState(() => {
    const v = entry?.weightKg ?? lastKg;
    return v == null ? "" : String(v);
  });
  const [day, setDay] = useState(() => (entry ? localDay(new Date(entry.measuredAt)) : today));
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const weightKg = parseBodyWeight(weight);
    if (weightKg === null) return setError("Enter a weight between 20 and 400 kg.");
    if (!day || day > today) return setError("Pick a day that isn't in the future.");
    // Keep the original time when the day is unchanged, so edits don't reorder entries.
    const measuredAt = entry && localDay(new Date(entry.measuredAt)) === day ? entry.measuredAt : measuredAtFor(day);
    const input = { weightKg, measuredAt, notes: notes.trim() || null };
    if (entry) await updateBodyWeight(db, entry.id, input);
    else await addBodyWeight(db, userId, input);
    requestSync();
    onClose();
  }

  async function remove() {
    if (!entry || !(await confirmDialog({ title: "Delete this weigh-in?", confirmLabel: "Delete", destructive: true }))) return;
    await deleteBodyWeight(db, entry.id);
    requestSync();
    onClose();
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={entry ? "Edit weigh-in" : "Log weight"} className="fixed inset-0 z-30 flex items-end bg-black/60" onClick={onClose}>
      <form
        onSubmit={save}
        className="mx-auto flex w-full max-w-md flex-col gap-3 rounded-t-3xl bg-surface p-5"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold">{entry ? "Edit weigh-in" : "Log weight"}</h2>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Weight (kg)
          <input
            inputMode="decimal"
            autoComplete="off"
            value={weight}
            onChange={(e) => { setWeight(e.target.value); setError(null); }}
            onFocus={(e) => e.target.select()}
            className="rounded-xl bg-surface-2 px-3 py-3 text-2xl font-semibold tabular-nums text-fg outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Date
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => { setDay(e.target.value); setError(null); }}
            className="rounded-xl bg-surface-2 px-3 py-3 text-base text-fg outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Note (optional)
          <input
            value={notes}
            maxLength={500}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. after breakfast"
            className="rounded-xl bg-surface-2 px-3 py-3 text-base text-fg outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
          />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="submit">Save</Button>
        {entry && (
          <button type="button" onClick={() => void remove()} className="w-full rounded-xl bg-surface-2 py-3 font-semibold text-danger">
            Delete weigh-in
          </button>
        )}
        <button type="button" onClick={onClose} className="w-full py-2 font-semibold text-accent">Cancel</button>
      </form>
    </div>
  );
}
