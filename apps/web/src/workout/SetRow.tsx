import { partnerFields, SET_TYPES, type PartnerValues, type SetType, type TrackingType, type WorkoutSet } from "@liftlog/shared";
import { useEffect, useRef, useState } from "react";
import { db } from "../data/db";
import { formatPartnerValues } from "../data/partners";
import { startRest } from "../data/rest";
import { finishSetTimer, startSetTimer, timerDisplay, useSetTimer } from "../data/set-timer";
import { toggleSetComplete, updatePartnerSet, updateSet, type SetPatch } from "../data/workouts";
import type { Reward } from "../data/rewards";
import { playChime, playReward, unlockAudio } from "./sound";
import { formatClock, formatKg, formatPrevious, parseDecimal, parseDuration, parseInteger } from "./format";
import { PlateSheet } from "./PlateSheet";
import { TrashIcon, TrophyIcon } from "../icons";
import { choices as sheetChoices, SheetSelect } from "../sheet";
import { SwipeToDelete } from "./SwipeToDelete";

export const TYPE_LABEL: Record<SetType, string> = { normal: "Normal set", warmup: "Warm-up", dropset: "Drop set", failure: "Failure" };
export const TYPE_BADGE: Record<SetType, string> = { normal: "", warmup: "W", dropset: "D", failure: "F" };
export const TYPE_COLOR: Record<SetType, string> = {
  normal: "text-fg",
  warmup: "text-warn",
  dropset: "text-purple-400",
  failure: "text-danger",
};

export const gridCols = (tracking: TrackingType, showRpe: boolean) => {
  const fields = tracking === "weight_reps" || tracking === "distance_duration" || tracking === "weight_distance" ? 2 : 1;
  return `2.25rem minmax(0,1fr) repeat(${fields + (showRpe ? 1 : 0)}, 3.75rem) 2.5rem`;
};

type SetValues = Pick<WorkoutSet, "weightKg" | "reps" | "durationSeconds" | "distanceM">;
export interface ValueField {
  id: string;
  aria: string;
  value: string;
  placeholder: string;
  mode: "decimal" | "numeric";
  commit: (s: string) => SetPatch;
}

/** The inputs of a set by how the exercise is logged, with last time's values as placeholders. */
export function valueFields(set: SetValues, previous: SetValues | undefined, tracking: TrackingType): ValueField[] {
  const fields: ValueField[] = [];
  if (tracking === "weight_reps" || tracking === "weight_distance") {
    fields.push({ id: "kg", aria: "Weight in kg", value: formatKg(set.weightKg), placeholder: formatKg(previous?.weightKg ?? null), mode: "decimal", commit: (s) => ({ weightKg: parseDecimal(s) }) });
  }
  if (tracking === "distance_duration") {
    fields.push({ id: "km", aria: "Distance in km", value: set.distanceM == null ? "" : formatKg(set.distanceM / 1000), placeholder: previous?.distanceM == null ? "" : formatKg(previous.distanceM / 1000), mode: "decimal", commit: (s) => { const km = parseDecimal(s); return { distanceM: km == null ? null : km * 1000 }; } });
  }
  if (tracking === "weight_distance") {
    fields.push({ id: "m", aria: "Distance in metres", value: formatKg(set.distanceM), placeholder: formatKg(previous?.distanceM ?? null), mode: "decimal", commit: (s) => ({ distanceM: parseDecimal(s) }) });
  }
  if (tracking === "weight_reps" || tracking === "reps_only") {
    fields.push({ id: "reps", aria: "Reps", value: set.reps == null ? "" : String(set.reps), placeholder: previous?.reps == null ? "" : String(previous.reps), mode: "numeric", commit: (s) => ({ reps: parseInteger(s) }) });
  }
  if (tracking === "duration" || tracking === "distance_duration") {
    fields.push({ id: "time", aria: "Time (m:ss)", value: formatClock(set.durationSeconds), placeholder: formatClock(previous?.durationSeconds ?? null), mode: "decimal", commit: (s) => ({ durationSeconds: parseDuration(s) }) });
  }
  return fields;
}

/** A friend's own numbers on a set, and what their empty fields stand for. */
export interface PartnerLine {
  userId: string;
  name: string;
  entered: { partnerWeightKg: number | null; partnerReps: number | null };
  prefill: PartnerValues;
}

export function SetRow(props: {
  set: WorkoutSet;
  workoutId: string;
  exerciseId: string;
  label: string;
  /** Shown in the row. Null when one line above the sets says it instead. */
  previous: WorkoutSet | undefined | null;
  /** What empty fields stand for and ✓ fills in: today's goal, or `previous`. */
  fill: WorkoutSet | undefined;
  tracking: TrackingType;
  showRpe: boolean;
  /** False for exercises inside a superset except the last: go straight to the next exercise. */
  restAfter?: boolean;
  /** Barbell exercise: offer the plate calculator for the set's weight. */
  barbell?: boolean;
  /** Beat-last-time or PR reward for this set (already filtered by the Rewards setting). */
  reward?: Reward;
  /** Logging friends' sets too: a line for each with their own weight and reps (issues #111 and #132). */
  partners?: PartnerLine[];
  onDelete: () => void;
}) {
  const { set, previous, fill, tracking, showRpe } = props;
  const done = set.completedAt !== null;
  const patch = (p: SetPatch) => updateSet(db, set.id, p);

  // Timed sets (plank, cardio): ▶ counts down from the target/previous time, or up without one.
  const timed = tracking === "duration" || tracking === "distance_duration";
  const timer = useSetTimer(db);
  const running = timed && timer?.setId === set.id ? timer : null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const i = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(i);
  }, [running]);
  const shown = running ? timerDisplay(running) : null;
  const [platesOpen, setPlatesOpen] = useState(false);
  const plateWeight = set.weightKg ?? fill?.weightKg ?? null;
  const showPlates = props.barbell && tracking === "weight_reps" && plateWeight != null && plateWeight > 0 && !(done && previous === null);

  // Play the reward sound only for a set the user just completed here, not when rows load.
  const justCompleted = useRef(false);
  const reward = done ? props.reward : undefined;
  useEffect(() => {
    if (!reward || !justCompleted.current) return;
    justCompleted.current = false;
    playReward(reward.kind);
  }, [reward]);

  async function completeAndRest() {
    justCompleted.current = true;
    await toggleSetComplete(db, set, fill, undefined, props.partners && new Map(props.partners.map((p) => [p.userId, p.prefill])));
    if (props.restAfter !== false) await startRest(db, { id: set.workoutExerciseId, workoutId: props.workoutId, exerciseId: props.exerciseId });
  }
  async function finishTimer(ranOut: boolean) {
    const seconds = await finishSetTimer(db, set.id);
    if (seconds == null) return;
    if (ranOut) {
      playChime();
      navigator.vibrate?.([200, 100, 200]);
    }
    await updateSet(db, set.id, { durationSeconds: seconds });
    if (!done) await completeAndRest();
  }
  useEffect(() => {
    if (shown?.done) void finishTimer(true);
    // finishTimer only acts once per run (see finishSetTimer).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown?.done]);

  const fields = valueFields(set, fill, tracking);
  if (showRpe) {
    fields.push({ id: "rpe", aria: "RPE", value: set.rpe == null ? "" : String(set.rpe), placeholder: "", mode: "decimal", commit: (s) => { const v = parseDecimal(s); return { rpe: v == null ? null : Math.min(10, Math.max(1, Math.round(v * 2) / 2)) }; } });
  }

  const row = (
    <div
      role="row"
      className={`grid items-center gap-2 rounded-lg px-1 py-1 transition-colors duration-300 ${done && !props.partners?.length ? "bg-emerald-500/15" : ""}`}
      style={{ gridTemplateColumns: gridCols(tracking, showRpe) }}
    >
      <SheetSelect
        label={`Set ${props.label} type`}
        title={`Set ${props.label}`}
        sections={[
          { title: "Set type", items: sheetChoices(SET_TYPES, set.setType, (t) => TYPE_LABEL[t]) },
          { items: [{ value: "delete" as const, label: "Delete set", icon: <TrashIcon />, destructive: true }] },
        ]}
        onSelect={(v) => (v === "delete" ? props.onDelete() : patch({ setType: v }))}
        className={`rounded-md py-1 text-center font-semibold active:bg-surface-2 ${TYPE_COLOR[set.setType]}`}
      >
        <span aria-hidden="true">{TYPE_BADGE[set.setType] || props.label}</span>
      </SheetSelect>
      <span className="flex min-w-0 items-center gap-1.5">
        {shown ? (
          <span role="timer" aria-label={`Set ${props.label} timer`} className="text-lg font-bold tabular-nums text-accent">
            {Math.floor(shown.seconds / 60)}:{String(shown.seconds % 60).padStart(2, "0")}
          </span>
        ) : reward ? (
          <RewardChip reward={reward} label={props.label} />
        ) : (
          previous !== null && <span className="truncate text-sm text-muted">{formatPrevious(previous, tracking)}</span>
        )}
        {showPlates && (
          <button
            aria-label={`Plates for set ${props.label}`}
            onClick={() => setPlatesOpen(true)}
            className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <rect x="1" y="11" width="22" height="2" rx="1" />
              <rect x="5" y="5" width="3" height="14" rx="1" />
              <rect x="9" y="7" width="2" height="10" rx="1" />
              <rect x="16" y="5" width="3" height="14" rx="1" />
              <rect x="13" y="7" width="2" height="10" rx="1" />
            </svg>
          </button>
        )}
        {timed && !done && (
          <button
            aria-label={running ? `Stop set ${props.label} timer` : `Start set ${props.label} timer`}
            onClick={() => {
              if (running) return void finishTimer(false);
              unlockAudio(); // inside the tap, for iOS
              void startSetTimer(db, set.id, set.durationSeconds ?? fill?.durationSeconds ?? null);
            }}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${running ? "bg-danger text-white" : "bg-accent/20 text-accent"}`}
          >
            {running ? "■" : "▶"}
          </button>
        )}
      </span>
      {fields.map((f) => (
        <NumberCell key={f.id} {...f} onCommit={(s) => patch(f.commit(s))} />
      ))}
      <button
        aria-label={done ? `Undo set ${props.label}` : `Complete set ${props.label}`}
        aria-pressed={done}
        onClick={async () => {
          if (!done) unlockAudio(); // must run inside the tap for iOS
          if (running) await finishSetTimer(db, set.id); // ticking it off by hand stops its timer
          if (done) {
            justCompleted.current = false;
            await toggleSetComplete(db, set, fill);
          }
          else await completeAndRest();
        }}
        data-done={done || undefined}
        className={`set-check grid h-9 w-9 place-items-center justify-self-end rounded-lg ${done ? "bg-emerald-500 text-white" : "bg-surface-2 text-muted"}`}
      >
        <SetCheck />
      </button>
      {platesOpen && plateWeight != null && <PlateSheet userId={set.userId} weightKg={plateWeight} onClose={() => setPlatesOpen(false)} />}
    </div>
  );
  const swipeLabel = `Delete ${set.setType === "warmup" ? "warm-up" : `set ${props.label}`}`;
  if (!props.partners?.length) return <SwipeToDelete label={swipeLabel} onDelete={props.onDelete}>{row}</SwipeToDelete>;
  const theirs = partnerFields(tracking);
  return (
    <SwipeToDelete label={swipeLabel} onDelete={props.onDelete}>
      <div role="rowgroup" aria-label={`Set ${props.label}`} className={`rounded-lg ${done ? "bg-emerald-500/15" : ""}`}>
        {row}
        {props.partners.map(({ userId, name, entered, prefill }) => (
          <div key={userId} role="row" aria-label={`${name}, set ${props.label}`} className="grid items-center gap-2 px-1 pb-1.5" style={{ gridTemplateColumns: gridCols(tracking, showRpe) }}>
            <span />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-accent">{name}</span>
              {previous !== null && <span className="block truncate text-xs text-muted">{formatPartnerValues(prefill, tracking)}</span>}
            </span>
            {/* Weight comes first in every exercise type that has it, so these line up with the user's own fields. */}
            {theirs.includes("partnerWeightKg") && (
              <NumberCell aria={`${name}'s weight in kg`} value={formatKg(entered.partnerWeightKg)} placeholder={formatKg(prefill.partnerWeightKg)} mode="decimal" onCommit={(s) => updatePartnerSet(db, set.id, userId, { partnerWeightKg: parseDecimal(s) })} />
            )}
            {theirs.includes("partnerReps") && (
              <NumberCell aria={`${name}'s reps`} value={entered.partnerReps == null ? "" : String(entered.partnerReps)} placeholder={prefill.partnerReps == null ? "" : String(prefill.partnerReps)} mode="numeric" onCommit={(s) => updatePartnerSet(db, set.id, userId, { partnerReps: parseInteger(s) })} />
            )}
          </div>
        ))}
      </div>
    </SwipeToDelete>
  );
}

/** A grey check, and a white one that is drawn over it when the set is done (index.css). */
function SetCheck() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path className="set-check-idle" d="M5 12.5l4.5 4.5L19 7.5" />
      <path className="set-check-drawn" pathLength="1" d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function RewardChip({ reward, label }: { reward: Reward; label: string }) {
  if (reward.kind === "pr") {
    return (
      <span
        role="status"
        aria-label={`Set ${label} new personal record: ${reward.label}`}
        title={reward.label}
        className="reward-pr inline-flex min-w-0 items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-black"
      >
        <TrophyIcon size={12} strokeWidth={2.5} />
        <span className="truncate">New PR</span>
      </span>
    );
  }
  return (
    <span
      role="status"
      aria-label={`Set ${label} beat last time: ${reward.label}`}
      className="reward-pop inline-flex min-w-0 items-center gap-0.5 rounded-full bg-good/20 px-2 py-0.5 text-xs font-semibold text-good"
    >
      <span aria-hidden="true">↑</span>
      <span className="truncate">{reward.label}</span>
    </span>
  );
}

export function NumberCell(props: { aria: string; value: string; placeholder: string; mode: "decimal" | "numeric"; onCommit: (s: string) => void }) {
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
