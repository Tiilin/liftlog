import { supersetPositions, type TrackingType } from "@liftlog/shared";
import { useState } from "react";
import type { WorkoutDetail } from "../data/history";
import { recordLabels, type RecordValue } from "../data/records";
import { describeSets, effectiveTracking } from "../data/tracking";
import { ChevronDown, ChevronRight, TrophyIcon } from "../icons";
import { ExerciseSummary } from "../library/ExerciseSummary";
import { navigate } from "../router";
import { TYPE_BADGE, TYPE_COLOR, valueFields } from "../workout/SetRow";

type Entry = WorkoutDetail["exercises"][number];
/** Set id → the records that set made. */
type Records = ReadonlyMap<string, RecordValue[]>;
const NO_RECORDS: Records = new Map();

/** What was done in a finished workout: a line per exercise, which opens to its sets. */
export function LoggedExercises({ exercises, overrides, records = NO_RECORDS, bare = false }: { /** Under a heading of its own already. */ bare?: boolean; exercises: Entry[]; overrides: Parameters<typeof effectiveTracking>[1]; records?: Records }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const positions = supersetPositions(exercises.map((e) => e.we.supersetGroup));
  const allOpen = exercises.every((e) => open.has(e.we.id));
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  if (!exercises.length) return null;
  return (
    <section aria-label="Exercises" className={bare ? "mt-1" : "mt-5"}>
      <header className="mb-1 flex items-center justify-between pl-1">
        {bare ? <span /> : <h2 className="font-semibold">Exercises</h2>}
        <button onClick={() => setOpen(allOpen ? new Set() : new Set(exercises.map((e) => e.we.id)))} className="px-1 py-2 text-sm font-semibold text-accent">
          {allOpen ? "Hide sets" : "Show all sets"}
        </button>
      </header>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
        {exercises.map(({ we, exercise, sets }, i) => {
          const sp = positions[i]!;
          const tracking = effectiveTracking(exercise, overrides);
          const isOpen = open.has(we.id);
          return (
            <li key={we.id} className={sp.group ? "border-l-4 border-l-violet-500" : ""}>
              {sp.letter && sp.first && <p className="px-3 pt-2.5 text-xs font-semibold uppercase tracking-wide text-violet-400">Superset {sp.letter}</p>}
              <button aria-expanded={isOpen} onClick={() => toggle(we.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-surface-2">
                <ExerciseSummary
                  exercise={exercise}
                  parts={describeSets(sets.map((s) => ({ ...s, repsMax: null })), tracking)}
                  note={
                    <>
                      {!isOpen && <RecordMarks values={sets.flatMap((s) => records.get(s.id) ?? [])} className="mt-1" />}
                      {we.notes && <span className="mt-0.5 block whitespace-pre-line text-sm text-note">{we.notes}</span>}
                    </>
                  }
                >
                  <span className={`block transition-transform ${isOpen ? "rotate-180" : ""}`}><ChevronDown size={20} /></span>
                </ExerciseSummary>
              </button>
              {isOpen && (
                <div className="px-3 pb-2">
                  <SetsDone name={exercise?.name ?? "Exercise"} sets={sets} tracking={tracking} records={records} />
                  <button onClick={() => navigate(`/exercises/${we.exerciseId}`)} className="mt-1 flex w-full items-center justify-center gap-1 py-2.5 text-sm font-semibold text-accent">
                    Exercise history
                    <ChevronRight />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A trophy per record: Weight, Volume, 1RM. Nothing without records. */
function RecordMarks({ values, className = "" }: { values: RecordValue[]; className?: string }) {
  if (!values.length) return null;
  return (
    <span className={`flex flex-wrap gap-x-3 gap-y-0.5 text-sm ${className}`}>
      <span className="sr-only">New records:</span>
      {recordLabels(values).map((label) => (
        <span key={label} className="inline-flex items-center gap-1">
          <span className="text-amber-500"><TrophyIcon size={14} strokeWidth={2.5} /></span>
          {label}
        </span>
      ))}
    </span>
  );
}

const HEAD: Record<string, string> = { kg: "kg", km: "km", m: "m", reps: "Reps", time: "Time" };

function SetsDone({ name, sets, tracking, records }: { name: string; sets: Entry["sets"]; tracking: TrackingType; records: Records }) {
  const showRpe = sets.some((s) => s.rpe != null);
  const rows = sets.map((s) => valueFields(s, undefined, tracking));
  const heads = (rows[0] ?? []).map((f) => HEAD[f.id]!);
  const gridTemplateColumns = `2.5rem repeat(${heads.length + (showRpe ? 1 : 0)}, minmax(0,1fr))`;
  const row = "grid items-center gap-2 text-center";
  let n = 0;
  return (
    <div role="table" aria-label={`${name} sets`} className="tabular-nums">
      <div role="row" className={`${row} pb-1 text-xs font-semibold uppercase tracking-wide text-muted`} style={{ gridTemplateColumns }}>
        {["Set", ...heads, ...(showRpe ? ["RPE"] : [])].map((h) => <span key={h} role="columnheader">{h}</span>)}
      </div>
      {sets.map((s, i) => {
        const label = s.setType === "warmup" ? "W" : String(++n);
        return (
          <div key={s.id} role="row" className={`${row} rounded-lg py-2 odd:bg-surface-2/60`} style={{ gridTemplateColumns }}>
            <span role="cell" className={`font-semibold ${s.setType === "normal" ? "text-muted" : TYPE_COLOR[s.setType]}`}>{TYPE_BADGE[s.setType] || label}</span>
            {rows[i]!.map((f) => <span key={f.id} role="cell" className="font-semibold">{f.value || "–"}</span>)}
            {showRpe && <span role="cell" className="text-muted">{s.rpe ?? "–"}</span>}
            {records.has(s.id) && (
              <span role="cell" className="col-start-2 -col-end-1 -mt-1">
                <RecordMarks values={records.get(s.id)!} className="justify-center" />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
