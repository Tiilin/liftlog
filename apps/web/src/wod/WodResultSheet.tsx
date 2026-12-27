import { formatWodResult, type Wod, type WodResult } from "@liftlog/shared";
import { useState, type FormEvent } from "react";
import { moveReps } from "../data/wods";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { parseInteger } from "../workout/format";
import { FIELD, Stepper } from "./parts";

/** The result and a note: when the clock has stopped, and to correct a saved one. */
export function WodResultSheet({ wod, title, initial, notes: savedNotes, onSave, onClose, closeLabel, onDiscard }: {
  wod: Wod;
  title: string;
  initial: WodResult;
  notes: string | null;
  onSave: (r: WodResult, notes: string | null) => Promise<void>;
  onClose: () => void;
  /** null = no button, the sheet can still be swiped away. */
  closeLabel: string | null;
  onDiscard?: () => void;
}) {
  const [rounds, setRounds] = useState(initial.rounds);
  /** Reps into the unfinished round. Moves are done in order, so one number says it all. */
  const [reps, setReps] = useState(initial.reps);
  const [time, setTime] = useState({ min: String(Math.floor(initial.seconds / 60)), s: String(initial.seconds % 60).padStart(2, "0") });
  const [notes, setNotes] = useState(savedNotes ?? "");
  const [saving, setSaving] = useState(false);
  const seconds = wod.format === "time" ? (parseInteger(time.min) ?? 0) * 60 + (parseInteger(time.s) ?? 0) : initial.seconds;
  const result: WodResult = { ...initial, seconds, rounds, reps };
  const starts = wod.moves.map((_, i) => wod.moves.slice(0, i).reduce((n, m) => n + moveReps(m), 0));
  const perRound = wod.moves.reduce((n, m) => n + moveReps(m), 0);

  const nothing = wod.format === "time" ? result.parts === 0 || seconds < 1 : rounds + reps === 0;

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    await onSave(result, notes.trim() || null);
  }

  return (
    <Sheet label={title} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3 px-1 pb-1">
        <h2 className="text-xl font-bold">{title}</h2>
        {!(wod.format === "time" && initial.parts === null) && <p aria-label="Result" aria-live="polite" className="text-3xl font-bold tabular-nums text-accent">{formatWodResult(wod, result)}</p>}

        {wod.format === "amrap" && (
          <>
            <Row label="Whole rounds"><Stepper label="Rounds" value={rounds} onChange={setRounds} /></Row>
            <div className="rounded-2xl bg-surface-2 px-4 py-2">
              <p className="pt-1 text-sm text-muted">How far into round {rounds + 1}?</p>
              {wod.moves.map((m, i) => {
                const max = moveReps(m);
                const done = Math.min(max, Math.max(0, reps - starts[i]!));
                return (
                  <div key={i} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0">{m.name}</span>
                    {/* A whole round is one more round, so the last rep can't be ticked here. */}
                    <Stepper label={m.name} value={done} max={starts[i]! + max >= perRound ? max - 1 : max} onChange={(v) => setReps(starts[i]! + v)}>
                      <span className={done ? "" : "text-muted"}>{done}<span className="text-sm font-normal text-muted">/{max}</span></span>
                    </Stepper>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {wod.format === "emom" && <Row label="Minutes you got it all done"><Stepper label="Minutes" value={rounds} max={wod.minutes!} onChange={setRounds} /></Row>}
        {wod.format === "time" && !!initial.parts && <p className="text-sm text-muted">What you got through is saved and counts as a workout too.</p>}
        {wod.format === "time" && initial.parts === null && (
          <fieldset>
            <legend className="mb-1 text-sm text-muted">Your time</legend>
            <div className="grid grid-cols-2 gap-2">
              {([["min", "Minutes"], ["s", "Seconds"]] as const).map(([k, name]) => (
                <span key={k} className="relative">
                  <input aria-label={name} inputMode="numeric" autoComplete="off" value={time[k]} onChange={(e) => setTime((t) => ({ ...t, [k]: e.target.value }))} onFocus={(e) => e.target.select()} className={`${FIELD} pr-12 !text-3xl font-bold tabular-nums`} />
                  <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{k}</span>
                </span>
              ))}
            </div>
          </fieldset>
        )}
        <label className="flex flex-col gap-1 text-sm text-muted">
          Note (optional)
          <input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. split the pull-ups in threes" className={FIELD} />
        </label>
        <Button type="submit" data-autofocus disabled={saving || nothing}>Save</Button>
        <div className="flex justify-center gap-8">
          {closeLabel && <button type="button" onClick={onClose} className="py-2 font-semibold text-accent">{closeLabel}</button>}
          {onDiscard && <button type="button" onClick={onDiscard} className="py-2 font-semibold text-danger">Discard</button>}
        </div>
      </form>
    </Sheet>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-2.5"><span>{label}</span>{children}</div>;
