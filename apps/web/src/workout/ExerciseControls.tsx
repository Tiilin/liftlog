import { TRACKING_TYPES, type TrackingType } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { REST_CHOICES } from "../data/rest";
import { TRACKING_LABEL } from "../data/tracking";
import { LogTypeIcon, NoteIcon, TimerIcon } from "../icons";
import { NoteField } from "../ui";
import { formatClock } from "./format";

/**
 * The row of controls under an exercise's name (workout and routine editor): rest timer,
 * log type and a note, so they are one tap away instead of in the ⋯ menu.
 */

const chip = "relative inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5 text-sm font-medium text-fg active:bg-border";

const restText = (sec: number) => (sec === 0 ? "Off" : formatClock(sec));

/** A chip that opens the native picker (a wheel on iOS). `null` is only offered with `defaultLabel`. */
export function RestChip({
  name,
  seconds,
  onChange,
  defaultLabel,
}: {
  name: string;
  seconds: number | null | undefined;
  onChange: (seconds: number | null) => void;
  defaultLabel?: string;
}) {
  // Keep a value set elsewhere (e.g. by Claude) selectable even if it isn't a standard choice.
  const choices: number[] = [...REST_CHOICES];
  if (seconds != null && !choices.includes(seconds)) choices.push(seconds);
  choices.sort((a, b) => a - b);
  return (
    <label className={chip}>
      <TimerIcon />
      <span>Rest: {seconds == null ? (defaultLabel ?? "") : restText(seconds)}</span>
      <select
        aria-label={`${name} rest timer`}
        value={seconds == null ? "default" : String(seconds)}
        onChange={(e) => onChange(e.target.value === "default" ? null : Number(e.target.value))}
        className="absolute inset-0 opacity-0"
      >
        {defaultLabel !== undefined && <option value="default">{defaultLabel}</option>}
        {choices.map((sec) => (
          <option key={sec} value={sec}>
            {sec === 0 ? "Off" : formatClock(sec)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function LogAsChip({ name, value, onChange }: { name: string; value: TrackingType; onChange: (t: TrackingType) => void }) {
  return (
    <label className={chip}>
      <LogTypeIcon />
      <span>{TRACKING_LABEL[value]}</span>
      <select
        aria-label={`${name} log as`}
        value={value}
        onChange={(e) => onChange(e.target.value as TrackingType)}
        className="absolute inset-0 opacity-0"
      >
        {TRACKING_TYPES.map((t) => (
          <option key={t} value={t}>
            Log as {TRACKING_LABEL[t].toLowerCase()}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Chips plus the exercise note. The note field shows once it has text; until then a
 * "Note" chip opens it.
 */
export function ExerciseControls({
  name,
  notes,
  onNotesChange,
  onNotesCommit,
  children,
  className = "",
}: {
  name: string;
  notes: string;
  onNotesChange?: (v: string) => void;
  onNotesCommit?: (v: string) => void;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const show = open || notes.trim() !== "";
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {!show && (
          <button type="button" aria-label={`Add ${name} note`} onClick={() => setOpen(true)} className={chip}>
            <NoteIcon />
            <span>Note</span>
          </button>
        )}
      </div>
      {show && (
        <NoteField
          label={`${name} notes`}
          value={notes}
          onChange={onNotesChange}
          onCommit={onNotesCommit}
          autoFocus={open}
          onBlur={(v) => {
            if (!v.trim()) setOpen(false);
          }}
        />
      )}
    </div>
  );
}
