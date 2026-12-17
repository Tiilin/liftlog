import type { SetType, TrackingType, WorkoutSet } from "@liftlog/shared";
import { useState } from "react";
import { db } from "../data/db";
import { startRest } from "../data/rest";
import { deleteSet, toggleSetComplete, updateSet, type SetPatch } from "../data/workouts";
import { unlockAudio } from "./sound";
import { formatDuration, formatKg, formatPrevious, parseDecimal, parseDuration, parseInteger } from "./format";

const TYPE_BADGE: Record<SetType, string> = { normal: "", warmup: "W", dropset: "D", failure: "F" };
const TYPE_COLOR: Record<SetType, string> = {
  normal: "text-white",
  warmup: "text-amber-400",
  dropset: "text-purple-400",
  failure: "text-red-400",
};

export const gridCols = (tracking: TrackingType, showRpe: boolean) => {
  const fields = tracking === "weight_reps" || tracking === "distance_duration" ? 2 : 1;
  return `2.25rem minmax(0,1fr) repeat(${fields + (showRpe ? 1 : 0)}, 3.75rem) 2.5rem`;
};

export function SetRow(props: {
  set: WorkoutSet;
  workoutId: string;
  exerciseId: string;
  label: string;
  previous: WorkoutSet | undefined;
  tracking: TrackingType;
  showRpe: boolean;
  /** False for exercises inside a superset except the last: go straight to the next exercise. */
  restAfter?: boolean;
}) {
  const { set, previous, tracking, showRpe } = props;
  const done = set.completedAt !== null;
  const patch = (p: SetPatch) => updateSet(db, set.id, p);

  const fields: { id: string; aria: string; value: string; placeholder: string; mode: "decimal" | "numeric"; commit: (s: string) => SetPatch }[] = [];
  if (tracking === "weight_reps") {
    fields.push({ id: "kg", aria: "Weight in kg", value: formatKg(set.weightKg), placeholder: formatKg(previous?.weightKg ?? null), mode: "decimal", commit: (s) => ({ weightKg: parseDecimal(s) }) });
  }
  if (tracking === "distance_duration") {
    fields.push({ id: "km", aria: "Distance in km", value: set.distanceM == null ? "" : formatKg(set.distanceM / 1000), placeholder: previous?.distanceM == null ? "" : formatKg(previous.distanceM / 1000), mode: "decimal", commit: (s) => { const km = parseDecimal(s); return { distanceM: km == null ? null : km * 1000 }; } });
  }
  if (tracking === "weight_reps" || tracking === "reps_only") {
    fields.push({ id: "reps", aria: "Reps", value: set.reps == null ? "" : String(set.reps), placeholder: previous?.reps == null ? "" : String(previous.reps), mode: "numeric", commit: (s) => ({ reps: parseInteger(s) }) });
  }
  if (tracking === "duration" || tracking === "distance_duration") {
    fields.push({ id: "time", aria: "Time (m:ss)", value: formatDuration(set.durationSeconds), placeholder: formatDuration(previous?.durationSeconds ?? null), mode: "decimal", commit: (s) => ({ durationSeconds: parseDuration(s) }) });
  }
  if (showRpe) {
    fields.push({ id: "rpe", aria: "RPE", value: set.rpe == null ? "" : String(set.rpe), placeholder: "", mode: "decimal", commit: (s) => { const v = parseDecimal(s); return { rpe: v == null ? null : Math.min(10, Math.max(1, Math.round(v * 2) / 2)) }; } });
  }

  return (
    <div
      role="row"
      className={`grid items-center gap-2 rounded-lg px-1 py-1 ${done ? "bg-emerald-500/15" : ""}`}
      style={{ gridTemplateColumns: gridCols(tracking, showRpe) }}
    >
      <label className={`relative text-center font-semibold ${TYPE_COLOR[set.setType]}`}>
        <span aria-hidden="true">{TYPE_BADGE[set.setType] || props.label}</span>
        <select
          aria-label={`Set ${props.label} type`}
          value={set.setType}
          onChange={(e) => (e.target.value === "delete" ? deleteSet(db, set.id) : patch({ setType: e.target.value as SetType }))}
          className="absolute inset-0 opacity-0"
        >
          <option value="normal">Normal set</option>
          <option value="warmup">Warm-up</option>
          <option value="dropset">Drop set</option>
          <option value="failure">Failure</option>
          <option value="delete">Delete set</option>
        </select>
      </label>
      <span className="truncate text-sm text-muted">{formatPrevious(previous, tracking)}</span>
      {fields.map((f) => (
        <NumberCell key={f.id} {...f} onCommit={(s) => patch(f.commit(s))} />
      ))}
      <button
        aria-label={done ? `Undo set ${props.label}` : `Complete set ${props.label}`}
        aria-pressed={done}
        onClick={async () => {
          if (!done) unlockAudio(); // must run inside the tap for iOS
          await toggleSetComplete(db, set, previous);
          if (!done && props.restAfter !== false) await startRest(db, props.workoutId, props.exerciseId);
        }}
        className={`flex h-9 w-9 items-center justify-center justify-self-end rounded-lg text-lg ${done ? "bg-emerald-500 text-white" : "bg-surface-2 text-muted"}`}
      >
        ✓
      </button>
    </div>
  );
}

function NumberCell(props: { aria: string; value: string; placeholder: string; mode: "decimal" | "numeric"; onCommit: (s: string) => void }) {
  // While editing, show the draft; otherwise show the stored value.
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      aria-label={props.aria}
      inputMode={props.mode}
      enterKeyHint="done"
      value={draft ?? props.value}
      placeholder={props.placeholder}
      onFocus={(e) => {
        setDraft(props.value);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== props.value) props.onCommit(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="w-full rounded-lg bg-surface-2 px-1 py-2 text-center text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted/70 focus:ring-2 focus:ring-accent"
    />
  );
}
