import { formatKg, formatWodResult, moveAmount, wodFormatLine, type Wod, type WodLevel, type WodMove } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../data/db";
import { bestAttempt, builtIn, deleteOwnWod, EASIER, FORMAT_HELP, saveOwnWod, startWod, useOwnWods, wodAttempts, wodVersion } from "../data/wods";
import { isLight, LEVEL_HELP, LEVEL_LABEL, levelLoads, levelOf, levelsOf, versionLine, wodAt, wodLevel } from "../data/wod-levels";
import { requestSync } from "../data/sync";
import { today } from "../data/today";
import { dailyWod, isDaily } from "../data/daily-wod";
import { confirmDialog } from "../dialog";
import { CheckIcon, ChevronRight, TrophyIcon } from "../icons";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { parseDecimal } from "../workout/format";
import { unlockAudio } from "../workout/sound";
import { FIELD, MoveText, Segments, Stepper } from "./parts";

/** One WOD: what to do, change it to fit you, start it, and how it went before. */
export function WodPage({ userId, id }: { userId: string; id: string }) {
  const ownWods = useOwnWods(userId);
  const own = ownWods?.find((w) => w.id === id);
  const known = builtIn(id);
  const attempts = useLiveQuery(() => wodAttempts(db, userId, id), [userId, id]);
  const picked = wodLevel.use();
  const [changed, setChanged] = useState<Wod | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  if (!attempts || !ownWods) return null;
  // A well-known one opens the way it was done last; a deleted one of your own lives on in its results.
  const standard = own ?? known ?? attempts[0]?.wod;
  if (!standard) return <main className="mx-auto max-w-md px-4 pt-4"><PageHeader title="WOD" parent="/wods" /><p className="mt-6 text-muted">This WOD is gone.</p></main>;
  const wod: Wod = changed ?? (known ? (attempts[0]?.wod ?? wodAt(known, picked)) : standard);
  const best = bestAttempt(wod, attempts);
  const levels = known ? levelsOf(known) : [];
  const level = levelOf(wod);
  const asWritten = known ? !!level : wodVersion(wod) === wodVersion(standard);
  function pick(l: WodLevel) {
    setChanged(wodAt(known!, l, isLight(wod)));
    void wodLevel.set(l);
  }

  async function remove() {
    if (!(await confirmDialog({ title: `Delete ${standard!.name}?`, message: "Results you already have stay in your history.", confirmLabel: "Delete", destructive: true }))) return;
    await deleteOwnWod(db, userId, id);
    requestSync();
    navigate("/wods", { replace: true });
  }
  async function start() {
    unlockAudio();
    const { id: wodId, name, format, minutes, rounds, scheme, alternate, moves, level: at } = wod;
    await startWod(db, userId, { id: wodId, name, format, minutes, rounds, scheme, alternate, moves, level: at }, dailyWod(today()).id === id ? today() : null);
    navigate("/");
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title={standard.name} parent="/wods" />
      <div className="-mt-2 px-1">
        <p className="font-semibold text-accent">{wodFormatLine(wod)}</p>
        <p className="text-sm text-muted">{FORMAT_HELP[wod.format]}.</p>
      </div>

      {levels.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <Segments label="Level" options={levels.map((l) => [l, LEVEL_LABEL[l]] as const)} value={level && !levels.includes(level) ? "rx" : level} onPick={pick} />
          {level && <p className="px-1 text-sm text-muted">{LEVEL_HELP[levels.includes(level) ? level : "rx"]}.</p>}
        </div>
      )}

      <section aria-label="What to do" className="overflow-hidden rounded-2xl bg-surface">
        <ul className="divide-y divide-border">
          {wod.moves.map((m, i) => (
            <li key={i}>
              <button onClick={() => setEditing(i)} className="flex min-h-13 w-full items-center gap-2 px-4 py-3 text-left active:bg-surface-2">
                <MoveText wod={wod} move={m} />
                <span className="text-muted"><ChevronRight /></span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-sm text-muted">
          {asWritten ? <span>Tap a move to change it</span> : <><span>Your version</span><button onClick={() => setChanged(known ? wodAt(known, wod.level ?? "rx") : standard)} className="min-h-8 font-semibold text-accent">{levels.length > 1 ? `Back to ${LEVEL_LABEL[wod.level ?? "rx"]}` : "Back to standard"}</button></>}
        </div>
      </section>
      {id === "murph" && <p className="-mt-2 px-1 text-sm text-muted">Often done in a 9 kg vest. Split up the pull-ups, push-ups and squats any way you like.</p>}

      {best && (
        <p className="flex items-center gap-2 rounded-2xl bg-surface px-4 py-3">
          <span className="text-amber-500"><TrophyIcon size={20} /></span>
          <span className="flex-1 text-sm text-muted">To beat</span>
          <span className="text-lg font-bold tabular-nums">{formatWodResult(best.wod, best.result)}</span>
        </p>
      )}
      <Button onClick={() => void start()}>Start {standard.name}</Button>

      {attempts.length > 0 && (
        <section aria-label="Your results" className="flex flex-col gap-2">
          <h2 className="mt-2 text-lg font-semibold">Your results</h2>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
            {attempts.map((a) => (
              <li key={a.workout.id}>
                <button onClick={() => navigate(`/workouts/${a.workout.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold tabular-nums">{formatWodResult(a.wod, a.result)}</span>
                    <span className="block text-sm text-muted">
                      {[new Date(a.workout.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }), versionLine(a.wod)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {a === best && <span className="text-amber-500"><TrophyIcon size={18} /></span>}
                  <span className="text-muted"><ChevronRight /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!own && isDaily(id) && (
        <Button variant="secondary" onClick={() => void saveOwnWod(db, userId, standard).then(requestSync)}>Keep it under Yours</Button>
      )}
      {own && (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => navigate(`/wods/${id}/edit`)}>Edit</Button>
          <Button variant="ghost" onClick={() => void remove()} className="text-danger">Delete</Button>
        </div>
      )}
      {editing !== null && (
        <MoveSheet
          key={editing}
          wod={wod}
          move={wod.moves[editing]!}
          original={standard.moves[editing] ?? wod.moves[editing]!}
          onChange={(m) => setChanged({ ...wod, moves: wod.moves.map((x, i) => (i === editing ? m : x)) })}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}

/** Lighter, fewer or an easier move. */
function MoveSheet({ wod, move, original, onChange, onClose }: { wod: Wod; move: WodMove; original: WodMove; onChange: (m: WodMove) => void; onClose: () => void }) {
  const exercise = useLiveQuery(async () => (move.slug ? ((await db.exercises.filter((e) => e.slug === move.slug).first()) ?? null) : null), [move.slug]);
  const [kg, setKg] = useState(move.kg === null ? "" : formatKg(move.kg));
  const loads = levelLoads(wod, move);
  const easier = original.slug ? (EASIER[original.slug] ?? []) : [];
  const step = move.unit === "m" ? 100 : move.unit === "s" ? 5 : (original.amount ?? 0) >= 50 ? 10 : 1;
  return (
    <Sheet label={move.name} title={move.name} onClose={onClose}>
      <div className="flex flex-col gap-4 px-1 pb-1">
        {move.kg !== null && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-sm text-muted">
              Weight (kg)
              <input inputMode="decimal" value={kg} onChange={(e) => { setKg(e.target.value); const n = parseDecimal(e.target.value); if (n !== null) onChange({ ...move, kg: n }); }} className={`${FIELD} text-xl font-semibold tabular-nums`} />
            </label>
            {loads.length > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted">Suggested</span>
                {loads.map((n) => (
                  <button key={n} type="button" aria-pressed={n === move.kg} onClick={() => { setKg(formatKg(n)); onChange({ ...move, kg: n }); }} className={`min-h-10 rounded-full px-4 font-semibold ${n === move.kg ? "bg-accent text-white" : "bg-surface-2"}`}>
                    {formatKg(n)} kg
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {move.amount !== null && (
          <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-2.5">
            <span>{move.unit === "m" ? "Distance" : move.unit === "s" ? "Seconds" : "Reps"}</span>
            <Stepper label={move.unit === "m" ? "Distance" : "Reps"} value={move.amount} min={step} max={10_000} step={step} onChange={(amount) => onChange({ ...move, amount })}>{moveAmount(wod, move)}</Stepper>
          </div>
        )}
        {easier.length > 0 && (
          <div role="radiogroup" aria-label="Move" className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface-2">
            {[{ slug: original.slug!, name: original.name, note: "As written" }, ...easier.map((e) => ({ ...e, note: "Easier" }))].map((o) => (
              <button key={o.slug} type="button" role="radio" aria-checked={o.slug === move.slug} onClick={() => onChange({ ...move, slug: o.slug, name: o.name })} className="flex min-h-12 items-center gap-3 px-4 py-3 text-left active:bg-border">
                <span className="flex-1">{o.name}</span>
                <span className="text-sm text-muted">{o.note}</span>
                <span className="w-4 text-accent">{o.slug === move.slug && <CheckIcon />}</span>
              </button>
            ))}
          </div>
        )}
        <Button onClick={onClose}>Done</Button>
        {exercise && <button onClick={() => navigate(`/exercises/${exercise.id}`)} className="w-full py-2 font-semibold text-accent">How to do it</button>}
      </div>
    </Sheet>
  );
}
