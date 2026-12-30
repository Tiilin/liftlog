import { moveLine } from "@liftlog/shared";
import { useState, type ReactNode } from "react";
import { CLASS_MINUTES, partMinutes } from "../data/class-plan";
import { db } from "../data/db";
import type { RoutineDraft } from "../data/routines";
import { expand, isSession } from "../data/routine-kind";
import { classMinutes, startSession } from "../data/sessions";
import { CheckIcon } from "../icons";
import { useExercisePeek } from "../library/ExercisePeek";
import { unlockAudio } from "../workout/sound";
import { guideBy, voiceOf } from "../data/yoga-run";
import { primeGuide } from "../workout/voice";
import { YogaOutline } from "./YogaOptions";
import { ShareButton, ShareRoutineSheet } from "../routines/ShareRoutineSheet";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { PartIcon, PartSummary, useDailyWod, type Kit } from "./parts";

/** A session before it starts: its parts, each of which can be left out today. */
export function SessionStart({ draft: plan, kit, userId, onClose, onStarted, onEdit, editLabel = "Edit", extra, sharedBy, timed = false }: {
  draft: RoutineDraft;
  kit: Kit;
  userId: string;
  onClose: () => void;
  onStarted: () => void;
  onEdit: () => void;
  editLabel?: string;
  extra?: ReactNode;
  /** The friend whose session it is. Your own saved ones can be shared from here. */
  sharedBy?: string;
  /** The suggested class comes in three lengths. */
  timed?: boolean;
}) {
  const draft = expand(plan, kit.routines);
  const daily = useDailyWod();
  const minutes = classMinutes.use();
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const by = guideBy.use();
  const [sharing, setSharing] = useState(false);
  const { open, peek } = useExercisePeek(userId);
  const parts = draft.parts ?? [];
  const total = parts.reduce((n, p) => n + (skip.has(p.id) ? 0 : partMinutes(p, draft.exercises, daily)), 0);
  const left = parts.filter((p) => !skip.has(p.id)).length;
  const toggle = (id: string) => setSkip((was) => { const next = new Set(was); if (!next.delete(id)) next.add(id); return next; });
  return (
    <Sheet label={`Start ${draft.name}`} onClose={onClose}>
      <div className="px-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold">{draft.name}</h2>
            {sharedBy && <p className="text-sm font-medium text-accent">Shared by {sharedBy}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {plan.id && !sharedBy && <ShareButton onClick={() => setSharing(true)} />}
            <button onClick={onEdit} className="rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-accent active:bg-border">{editLabel}</button>
          </div>
        </div>
        <p aria-live="polite" className="mt-0.5 text-sm text-muted">{parts.length > 1 && `${left} ${left === 1 ? "part" : "parts"} · `}{parts.length > 1 ? "about" : "About"} {total} min</p>
        {extra}
        {timed && (
          <div className="mt-4">
            <p aria-hidden="true" className="mb-1.5 text-sm text-muted">Time you have, at most</p>
            <Segments label="Time you have" options={CLASS_MINUTES.map((m) => [String(m), `${m} min`] as const)} value={String(minutes)} onPick={(m) => void classMinutes.set(Number(m) as (typeof CLASS_MINUTES)[number])} />
          </div>
        )}
        {parts.length === 1 && parts[0]!.yoga ? <div className="mt-5"><YogaOutline yoga={parts[0]!.yoga} onOpen={open} /></div> : parts.length === 1 ? (
          <div className="mt-4 rounded-2xl bg-surface-2 px-3 py-3">
            <div className="flex items-center gap-3"><PartIcon kind={parts[0]!.kind} /><PartSummary part={parts[0]!} draft={draft} kit={kit} daily={daily} /></div>
            {!!parts[0]!.circuit?.moves.length && <ol className="mt-2 border-t border-border pt-2">{parts[0]!.circuit.moves.map((m, i) => <li key={i} className="flex justify-between gap-3 py-1"><span>{m.name}</span><span className="shrink-0 tabular-nums text-muted">{moveLine(parts[0]!.circuit!, i)}</span></li>)}</ol>}
          </div>
        ) : <ul aria-label="Parts" className="mt-4 flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
          {parts.map((p) => {
            const on = !skip.has(p.id);
            return (
              <li key={p.id}>
                <button role="checkbox" aria-checked={on} aria-label={p.name} onClick={() => toggle(p.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-border">
                  <span className={`flex min-w-0 flex-1 items-center gap-3 ${on ? "" : "opacity-40"}`}>
                    <PartIcon kind={p.kind} />
                    <PartSummary part={p} draft={draft} kit={kit} daily={daily} />
                  </span>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${on ? "bg-accent text-white" : "bg-border"}`}>{on && <CheckIcon />}</span>
                </button>
              </li>
            );
          })}
        </ul>}
        <div className="sticky bottom-0 -mx-1 mt-4 bg-surface px-1 pt-3">
          <Button disabled={!left} onClick={() => { if (!parts.every((p) => p.yoga)) unlockAudio(); if (by !== "off" && parts.some((p) => p.yoga)) primeGuide(voiceOf(by)); void startSession(db, userId, draft, skip).then(onStarted); }}>{parts.length === 1 && parts[0]!.yoga ? "Start yoga" : "Start workout"}</Button>
          {parts.length > 1 && <p className="pt-2 text-center text-sm text-muted">Untick what you don't have time for today.</p>}
        </div>
      </div>
      {peek}
      {sharing && plan.id && <ShareRoutineSheet routineId={plan.id} routineName={plan.name} what={isSession(plan) ? "session" : "routine"} userId={userId} onClose={() => setSharing(false)} />}
    </Sheet>
  );
}
