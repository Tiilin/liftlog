import { MAX_PLANNED_SETS, SET_TYPES, type SetType, type TargetSet, type TrackingType } from "@liftlog/shared";
import { useState } from "react";
import { ChevronDown, TrashIcon } from "../icons";
import { choices, SheetSelect } from "../sheet";
import { DeletedSet } from "../workout/DeletedSet";
import { SwipeToDelete } from "../workout/SwipeToDelete";
import { NumberCell, TYPE_BADGE, TYPE_COLOR, TYPE_LABEL, valueFields } from "../workout/SetRow";
import { parseInteger } from "../workout/format";

const HEAD: Record<string, string> = { kg: "kg", km: "km", m: "m", reps: "Reps", time: "Time" };

/** An exercise's plan set by set, laid out like the sets during a workout. */
export function SetTable({
  name,
  tracking,
  sets,
  onChange,
  range,
  onRangeChange,
}: {
  name: string;
  tracking: TrackingType;
  sets: TargetSet[];
  onChange: (sets: TargetSet[]) => void;
  /** Reps as a range, e.g. 8 to 12. */
  range: boolean;
  onRangeChange: (range: boolean) => void;
}) {
  const hasReps = tracking === "weight_reps" || tracking === "reps_only";
  const ranged = range && hasReps;
  const heads = valueFields(sets[0] ?? EMPTY, undefined, tracking).map((f) => f.id);
  const gridTemplateColumns = ["2.5rem", ...heads.map((h) => (h === "reps" && ranged ? "minmax(0,1.5fr)" : "minmax(0,1fr)"))].join(" ");

  /** The sets after this one that had the same value follow along, so an even plan takes one edit. */
  const patch = (i: number, input: Partial<TargetSet>) => {
    // Zero reps or seconds is no target.
    const p = { ...input, ...("reps" in input && { reps: input.reps || null }), ...("durationSeconds" in input && { durationSeconds: input.durationSeconds || null }) };
    const before = sets[i]!;
    const keys = Object.keys(p) as (keyof TargetSet)[];
    let following = true;
    onChange(
      sets.map((s, j) => {
        if (j < i) return s;
        if (j > i && !(following &&= s.setType === before.setType && keys.every((k) => s[k] === before[k]))) return s;
        return { ...s, ...p };
      }),
    );
  };

  /** Sets removed just now, in order. `at` is how many of the remaining sets come before it. */
  const [removed, setRemoved] = useState<{ id: string; at: number; set: TargetSet; label: string }[]>([]);
  /** Rows have no ids of their own, so they start afresh when their numbers shift. */
  const [version, setVersion] = useState(0);
  const remove = (i: number, label: string) => {
    const set = sets[i]!;
    setRemoved((all) => [...all.filter((r) => r.at <= i), { id: crypto.randomUUID(), at: i, set, label }, ...all.filter((r) => r.at > i).map((r) => ({ ...r, at: r.at - 1 }))]);
    setVersion((v) => v + 1);
    onChange(sets.filter((_, j) => j !== i));
  };
  const undo = (id: string) => {
    const k = removed.findIndex((r) => r.id === id);
    const { at, set } = removed[k]!;
    setRemoved(removed.flatMap((r, j) => (j === k ? [] : [j > k ? { ...r, at: r.at + 1 } : r])));
    setVersion((v) => v + 1);
    onChange([...sets.slice(0, at), set, ...sets.slice(at)]);
  };
  const removedWhere = (here: (at: number) => boolean) =>
    removed.filter((r) => here(r.at)).map((r) => <DeletedSet key={r.id} label={r.label} onUndo={() => undo(r.id)} onGone={() => setRemoved((all) => all.filter((x) => x.id !== r.id))} />);

  let n = 0;
  return (
    <>
      <div role="table" aria-label={`${name} sets`} className="flex flex-col gap-1.5 [--set-row-gap:0.375rem] [--set-row-height:2.5rem]">
        <div role="row" className="grid items-center gap-2 text-center text-xs font-semibold uppercase tracking-wide text-muted" style={{ gridTemplateColumns }}>
          <span role="columnheader">Set</span>
          {heads.map((h) =>
            h === "reps" ? (
              <span key={h} role="columnheader">
                <SheetSelect
                  label={`${name} reps as`}
                  title="Plan reps as"
                  sections={[{ items: choices([false, true], range, (r) => (r ? "Rep range, e.g. 8 to 12" : "One number")) }]}
                  onSelect={onRangeChange}
                  className="-my-1 inline-flex items-center gap-1 rounded-md px-2 py-2 uppercase active:bg-surface-2"
                >
                  <span>{ranged ? "Rep range" : "Reps"}</span>
                  <ChevronDown size={14} />
                </SheetSelect>
              </span>
            ) : (
              <span key={h} role="columnheader">{HEAD[h]}</span>
            ),
          )}
        </div>
        {[...sets.flatMap((s, i) => {
          const label = s.setType === "warmup" ? "W" : String(++n);
          const title = s.setType === "warmup" ? "Warm-up" : `Set ${label}`;
          return [
            ...removedWhere((at) => at === i),
            <SwipeToDelete key={`${version}-${i}`} label={`Delete ${name} set ${i + 1}`} disabled={sets.length === 1} onDelete={() => remove(i, title)}>
              <div role="row" className="grid items-center gap-2" style={{ gridTemplateColumns }}>
                <SheetSelect<SetType | "delete">
                  label={`${name} set ${i + 1} type`}
                  title={title}
                  sections={[
                    { title: "Set type", items: choices(SET_TYPES, s.setType, (t) => TYPE_LABEL[t]) },
                    ...(sets.length > 1 ? [{ items: [{ value: "delete" as const, label: "Remove set", icon: <TrashIcon />, destructive: true }] }] : []),
                  ]}
                  onSelect={(v) => (v === "delete" ? remove(i, title) : onChange(sets.map((x, j) => (j === i ? { ...x, setType: v } : x))))}
                  className={`h-10 rounded-lg bg-surface-2 text-center font-semibold active:bg-border ${TYPE_COLOR[s.setType]}`}
                >
                  <span aria-hidden="true">{TYPE_BADGE[s.setType] || label}</span>
                </SheetSelect>
                {valueFields(s, undefined, tracking).map((f) => {
                  const cell = <NumberCell key={f.id} {...f} aria={`${name} set ${i + 1}: ${f.aria.toLowerCase()}`} placeholder="–" onCommit={(text) => patch(i, f.commit(text) as Partial<TargetSet>)} />;
                  if (f.id !== "reps" || !ranged) return cell;
                  return (
                    <span key={f.id} className="flex items-center gap-1.5">
                      {cell}
                      <span className="text-sm text-muted">to</span>
                      <NumberCell aria={`${name} set ${i + 1}: most reps`} value={s.repsMax == null ? "" : String(s.repsMax)} placeholder="–" mode="numeric" onCommit={(text) => patch(i, { repsMax: parseInteger(text) || null })} />
                    </span>
                  );
                })}
              </div>
            </SwipeToDelete>,
          ];
        }), ...removedWhere((at) => at >= sets.length)]}
      </div>
      <button
        type="button"
        aria-label={`Add set to ${name}`}
        onClick={() => onChange([...sets, { ...(sets.at(-1) ?? EMPTY) }])}
        disabled={sets.length + removed.length >= MAX_PLANNED_SETS}
        className="mt-2.5 w-full rounded-lg bg-surface-2 py-2.5 text-sm font-semibold active:bg-border disabled:opacity-40"
      >
        + Add set
      </button>
    </>
  );
}

const EMPTY: TargetSet = { setType: "normal", reps: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null };
