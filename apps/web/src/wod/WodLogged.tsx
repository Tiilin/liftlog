import { formatElapsed, formatWodResult, wodFormatLine, workoutPartners, type LoggedWod, type WodResult, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { setWorkoutPartners } from "../data/partners";
import { requestSync } from "../data/sync";
import { bestAttempt, saveWodResult, wodAttempts } from "../data/wods";
import { versionLine } from "../data/wod-levels";
import { discardWorkout } from "../data/workouts";
import { confirmDialog } from "../dialog";
import type { useFriendsToTag } from "../friends/store";
import { ChevronLeft, FlameIcon, TrophyIcon } from "../icons";
import { navigate } from "../router";
import { Button } from "../ui";
import { PartnerChip } from "../workout/PartnerChip";
import { MoveText } from "./parts";
import { WodResultSheet } from "./WodResultSheet";

/** A finished WOD in the history. */
export function WodLogged({ workout, wod, result, partners, onBack }: { workout: Workout; wod: LoggedWod; result: WodResult; partners: ReturnType<typeof useFriendsToTag>; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  const best = useLiveQuery(async () => bestAttempt(wod, await wodAttempts(db, workout.userId, wod.id)), [workout.id, wod]);
  const started = new Date(workout.startedAt);
  const tagged = workoutPartners(workout);
  const slowest = Math.max(...result.splits, 1);

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this workout?", message: "This can't be undone.", confirmLabel: "Delete workout", destructive: true }))) return;
    await discardWorkout(db, workout.id);
    requestSync();
    onBack();
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-28 pt-4">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="-ml-2 flex items-center text-accent"><ChevronLeft />Back</button>
        <button onClick={() => setEditing(true)} className="px-1 py-1 font-semibold text-accent">Edit</button>
      </div>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><span className="text-accent"><FlameIcon size={28} /></span>{wod.name}</h1>
        <p className="mt-1 text-muted">{started.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, {started.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</p>
      </div>
      <section aria-label="Result" className="rounded-2xl bg-surface p-5">
        <p className="text-sm text-muted">{[wodFormatLine(wod), versionLine(wod)].filter(Boolean).join(" · ")}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums">{formatWodResult(wod, result)}</p>
        {best?.workout.id === workout.id && <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold"><span className="text-amber-500"><TrophyIcon /></span>Your best</p>}
        <ul className="mt-4 border-t border-border pt-3">
          {wod.moves.map((m, i) => <li key={i} className="flex py-1"><MoveText wod={wod} move={m} /></li>)}
        </ul>
      </section>
      {result.splits.length > 1 && (
        <section aria-label="Rounds" className="rounded-2xl bg-surface p-4">
          <h2 className="font-semibold">Time per round</h2>
          <ol className="mt-2 flex flex-col gap-1.5 text-sm tabular-nums">
            {result.splits.map((s, i) => (
              <li key={i} className="grid grid-cols-[1.5rem_1fr_3rem] items-center gap-2">
                <span className="text-muted">{i + 1}</span>
                <span aria-hidden="true" className="h-2.5 rounded-full bg-accent" style={{ width: `${Math.max(4, (s / slowest) * 100)}%` }} />
                <span className="text-right font-semibold">{formatElapsed(s * 1000)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {workout.notes && <p aria-label="Note" className="whitespace-pre-line rounded-2xl bg-surface p-4 text-sm text-note">{workout.notes}</p>}
      {(partners.length > 0 || tagged.length > 0) && <PartnerChip partners={partners} value={tagged} finished onChange={(p) => void setWorkoutPartners(db, workout.id, p).then(requestSync)} />}
      <Button variant="secondary" onClick={() => navigate(`/wods/${wod.id}`)}>See all {wod.name} results</Button>
      <Button variant="ghost" onClick={() => void remove()} className="text-danger">Delete workout</Button>
      {editing && (
        <WodResultSheet
          wod={wod}
          title="Edit result"
          initial={result}
          notes={workout.notes}
          onSave={async (r, notes) => {
            await saveWodResult(db, workout, wod, r, notes);
            requestSync();
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
          closeLabel="Cancel"
        />
      )}
    </main>
  );
}
