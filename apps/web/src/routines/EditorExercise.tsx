import { expandTarget, suggestLight, targetFromSets, TRACKING_TYPES, type Exercise, type SupersetPosition, type TrackingType, type Variant } from "@liftlog/shared";
import { useState } from "react";
import type { RoutineDraft, TargetDraft } from "../data/routines";
import { DEFAULT_HEAVY, heavySets, isHeavyPlan } from "../data/heavy-plan";
import { TRACKING_LABEL } from "../data/tracking";
import { LinkIcon, ReorderIcon, TargetIcon, TrashIcon, UnlinkIcon } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { SheetSelect } from "../sheet";
import { ExerciseControls, RestChip } from "../workout/ExerciseControls";
import { HeavyEditor } from "./HeavyEditor";
import { SetTable } from "./SetTable";

type Entry = RoutineDraft["exercises"][number];
const SCOPES = ["both", "heavy", "light"] as const;
const SCOPE_LABEL: Record<(typeof SCOPES)[number], string> = { both: "Heavy and light days", heavy: "Heavy days only", light: "Light days only" };

/** One exercise in the routine editor, for the day being edited (`day` is "heavy" without heavy and light days). */
export function EditorExercise({
  entry,
  exercise,
  tracking,
  variants,
  day,
  superset,
  linkedToNext,
  hasNext,
  onChange,
  onLogAs,
  onReorder,
  onToggleSuperset,
  onRemove,
  onOpen,
}: {
  entry: Entry;
  exercise: Exercise | undefined;
  tracking: TrackingType;
  variants: boolean;
  day: Variant;
  superset: SupersetPosition;
  linkedToNext: boolean;
  hasNext: boolean;
  onChange: (patch: Partial<Entry>) => void;
  onLogAs: (t: TrackingType) => void;
  onReorder: () => void;
  onToggleSuperset: () => void;
  onRemove: () => void;
  /** Look at the exercise itself. */
  onOpen: (id: string) => void;
}) {
  const name = exercise?.name ?? "Exercise";
  const [range, setRange] = useState(() => [entry.heavy, entry.light].some((t) => t.list?.some((s) => s.repsMax != null)));
  const scope = variants ? (entry.variant ?? null) : null;
  const heavy = day === "heavy" && isHeavyPlan(expandTarget(entry.heavy));
  const skipped = scope !== null && scope !== day;

  const changeRange = (on: boolean) => {
    if (on === range) return;
    setRange(on);
    const convert = (t: TargetDraft) => targetFromSets(expandTarget(t).map((s) => ({ ...s, repsMax: on && s.reps != null ? s.reps + 2 : null })));
    onChange({ heavy: convert(entry.heavy), light: convert(entry.light) });
  };

  const menu = (
    <SheetSelect
      label={`${name} options`}
      title={name}
      sections={[
        {
          items: [
            { value: "reorder", label: "Reorder exercises", icon: <ReorderIcon /> },
            ...(hasNext ? [{ value: "superset", label: linkedToNext ? "Unlink superset with next" : "Superset with next", icon: linkedToNext ? <UnlinkIcon /> : <LinkIcon size={20} strokeWidth={2} /> }] : []),
            ...(tracking === "weight_reps" && day === "heavy" ? [{ value: "plan", label: heavy ? "Plan as ordinary sets" : "Heavy set and back-off sets", icon: <TargetIcon size={20} /> }] : []),
            { value: "remove", label: "Remove exercise", icon: <TrashIcon />, destructive: true },
          ],
        },
        ...(variants ? [{ title: "Use on", items: SCOPES.map((s) => ({ value: `scope:${s}`, label: SCOPE_LABEL[s], checked: s === (scope ?? "both") })) }] : []),
        { title: "Log as", items: TRACKING_TYPES.map((t) => ({ value: `track:${t}`, label: TRACKING_LABEL[t], checked: t === tracking })) },
      ]}
      onSelect={(v) => {
        if (v === "reorder") onReorder();
        else if (v === "superset") onToggleSuperset();
        else if (v === "remove") onRemove();
        else if (v === "plan") onChange({ heavy: targetFromSets(heavy ? expandTarget({ sets: 3, reps: 5 }) : heavySets(DEFAULT_HEAVY[3])) });
        else if (v.startsWith("track:")) onLogAs(v.slice(6) as TrackingType);
        else onChange({ variant: v === "scope:both" ? null : (v.slice(6) as Variant) });
      }}
      className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl text-muted active:bg-surface-2"
    >
      <span aria-hidden="true">⋯</span>
    </SheetSelect>
  );

  if (skipped) {
    return (
      <section aria-label={name} className="flex items-center gap-3 rounded-2xl border border-dashed border-border py-1.5 pl-3 pr-3">
        <ExerciseThumb exercise={exercise} name={exercise?.name} className="h-8 w-8 opacity-60" />
        <span className="min-w-0 flex-1 text-sm text-muted">
          <span className="block truncate font-semibold">{name}</span>
          {SCOPE_LABEL[scope]}
        </span>
        {menu}
      </section>
    );
  }

  return (
    <section aria-label={name} className={`rounded-2xl bg-surface p-3 ${superset.group ? "border-l-4 border-violet-500" : ""}`}>
      {superset.letter && <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-violet-400">Superset {superset.letter}</p>}
      <header className="mb-2 flex items-center gap-3">
        <button type="button" aria-label={`Open ${name}`} onClick={() => onOpen(entry.exerciseId)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left active:opacity-70">
          <ExerciseThumb exercise={exercise} name={exercise?.name} className="h-11 w-11" />
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-semibold leading-snug text-accent">{exercise?.name ?? "…"}</span>
            {scope && <span className={`block text-sm font-medium ${scope === "heavy" ? "text-accent" : "text-fg"}`}>{SCOPE_LABEL[scope]}</span>}
          </span>
        </button>
        {menu}
      </header>
      <ExerciseControls name={name} notes={entry.notes} onNotesChange={(notes) => onChange({ notes })} className="mb-3">
        <RestChip name={name} seconds={entry.restSeconds ?? null} defaultLabel="Default" onChange={(restSeconds) => onChange({ restSeconds })} />
      </ExerciseControls>
      {heavy ? <HeavyEditor name={name} sets={expandTarget(entry.heavy)} onChange={(sets) => onChange({ heavy: targetFromSets(sets) })} /> : <SetTable
        key={day}
        name={name}
        tracking={tracking}
        sets={expandTarget(entry[day])}
        onChange={(sets) => onChange(day === "heavy" ? { heavy: targetFromSets(sets) } : { light: targetFromSets(sets), lightAuto: false })}
        range={range}
        onRangeChange={changeRange}
      />}
      {variants && day === "light" && scope === null && (
        entry.lightAuto ? (
          <p className="mt-2.5 text-center text-xs text-muted">Suggested from the heavy day. Change anything you like.</p>
        ) : (
          <button onClick={() => onChange({ light: suggestLight(entry.heavy), lightAuto: true })} className="mt-1 w-full py-2 text-sm font-semibold text-accent">Suggest from heavy day</button>
        )
      )}
    </section>
  );
}
