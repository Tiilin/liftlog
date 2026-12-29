import { formatElapsed, formatKg, formatWodResult, moveAmount, wodSteps, type LoggedWod, type WodResult, type Workout } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { db } from "../data/db";
import { finishPageFacts } from "../data/finish-page";
import { dismissFinishSummary, saveFinishSummary } from "../data/rewards";
import { useRewards, useWeeklyGoal } from "../data/settings";
import { requestSync } from "../data/sync";
import { bestAttempt, minuteMoves, movesLine, saveWodResult, wodAttempts, wodRun, type WodRun } from "../data/wods";
import { discardWorkout } from "../data/workouts";
import { confirmDialog } from "../dialog";
import { CheckIcon, TrophyIcon } from "../icons";
import { Button } from "../ui";
import { playChime, playWarning, unlockAudio } from "../workout/sound";
import { useWakeLock } from "../workout/useWakeLock";
import { MoveText } from "./parts";
import { WodResultSheet } from "./WodResultSheet";

/** Two taps closer than this are one round, not two. */
const DOUBLE_TAP_MS = 700;

/** A WOD in progress: the clock, what to do now, and one big button for sweaty hands. */
export function ActiveWod({ workout, wod, within }: { workout: Workout; wod: LoggedWod; /** When it is one part of a session, which goes on afterwards. */ within?: { onSave: (wod: LoggedWod, result: WodResult, notes: string | null) => Promise<void>; onCancel: () => Promise<void> } }) {
  useWakeLock();
  const run = useLiveQuery(() => wodRun.get(db), []);
  const attempts = useLiveQuery(() => wodAttempts(db, workout.userId, wod.id), [workout.userId, wod.id]);
  const rewardsOn = useRewards();
  const weeklyGoal = useWeeklyGoal();
  const [now, setNow] = useState(() => Date.now());
  const [resultOpen, setResultOpen] = useState(true);

  const steps = wod.format === "time" ? wodSteps(wod) : [];
  const totalMs = wod.format === "time" ? null : wod.minutes! * 60_000;
  const mine = run?.workoutId === workout.id ? run : null;
  const allDone = wod.format === "time" && !!mine && mine.marks.length >= steps.length;
  const endedAt = !mine ? null : (mine.stoppedAt ?? (allDone ? mine.marks[steps.length - 1]! : totalMs !== null && now >= mine.startsAt + totalMs ? mine.startsAt + totalMs : null));

  useEffect(() => {
    if (endedAt !== null) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
  }, [endedAt, mine?.startsAt]);

  const ms = mine ? (endedAt ?? Math.max(now, mine.startsAt - 10_000)) - mine.startsAt : 0;
  useClockSounds(wod, mine ? Math.floor(ms / 1000) : null, endedAt !== null);

  async function discard() {
    if (within) {
      if (await confirmDialog({ title: `Leave ${wod.name}?`, message: "The rest of your session is kept.", confirmLabel: "Leave", destructive: true })) await within.onCancel();
      return;
    }
    if (!(await confirmDialog({ title: `Discard ${wod.name}?`, message: "Nothing will be saved.", confirmLabel: "Discard", destructive: true }))) return;
    await discardWorkout(db, workout.id);
    await wodRun.clear(db);
    requestSync();
  }

  if (run === undefined || attempts === undefined) return null;
  // Started on another device: the clock is there, so only the result can be entered here.
  const seconds = Math.max(0, Math.round(ms / 1000));
  const best = bestAttempt(wod, attempts);
  const set = (patch: Partial<WodRun>) => mine && wodRun.set({ ...mine, ...patch }, db);
  const marks = mine?.marks ?? [];

  function mark() {
    if (!mine) return;
    const at = Date.now();
    if (at - (marks.at(-1) ?? 0) < DOUBLE_TAP_MS) return;
    unlockAudio();
    if (allDone) return;
    if (marks.length + 1 === steps.length) playChime();
    setResultOpen(true);
    void set({ marks: [...marks, at] });
  }

  async function save(result: WodResult, notes: string | null) {
    if (within) return within.onSave(wod, result, notes);
    if (rewardsOn) await saveFinishSummary(db, { beat: [], prs: [], workoutId: workout.id, ready: false });
    await saveWodResult(db, workout, wod, result, notes, mine ? new Date(mine.startsAt).toISOString() : undefined);
    const page = rewardsOn ? await finishPageFacts(db, workout.id, { beat: [], prs: [] }, weeklyGoal).catch(() => null) : null;
    if (page) await saveFinishSummary(db, page);
    else await dismissFinishSummary(db);
    await wodRun.clear(db);
    requestSync();
  }

  if (mine && ms < 0) {
    return (
      <Page>
        <h1 className="text-center text-lg font-bold">{wod.name}</h1>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8">
          <p className="text-muted">Get ready</p>
          <p role="timer" aria-label="Starts in" className="text-[9rem] font-bold leading-none tabular-nums text-accent">{Math.ceil(-ms / 1000)}</p>
          <ul className="mt-6 w-full rounded-2xl bg-surface px-4 py-2">
            {(wod.format === "emom" ? minuteMoves(wod, 0) : wod.moves).map((m, i) => <li key={i} className="flex py-1.5"><MoveText wod={wod} move={m} round={0} /></li>)}
          </ul>
        </div>
        <Button onClick={() => { unlockAudio(); void set({ startsAt: Date.now() }); }}>Start now</Button>
        <Button variant="ghost" onClick={() => void discard()} className="mt-1">Cancel</Button>
      </Page>
    );
  }

  const over = endedAt !== null;
  const step = steps[Math.min(marks.length, steps.length - 1)];
  const minute = Math.min((wod.minutes ?? 1) - 1, Math.floor(ms / 60_000));
  const lastLap = marks.length ? marks.at(-1)! - (marks.at(-2) ?? mine!.startsAt) : null;
  const clock = totalMs === null ? ms : wod.format === "amrap" ? Math.ceil((totalMs - ms) / 1000) * 1000 : over ? 0 : Math.ceil((60_000 - (ms % 60_000)) / 1000) * 1000;
  const splitMarks = wod.format === "time" ? marks.filter((_, i) => (i + 1) % wod.moves.length === 0) : marks;
  const splits = mine ? splitMarks.map((t, i) => Math.round((t - (splitMarks[i - 1] ?? mine.startsAt)) / 1000)) : [];

  return (
    <Page>
      <h1 className="text-center text-lg font-bold">{wod.name}</h1>
      <p role="timer" aria-label={wod.format === "time" ? "Elapsed time" : "Time left"} className={`mt-2 text-center text-7xl font-bold leading-none tabular-nums tracking-tight ${wod.format !== "time" && clock <= 10_000 && !over ? "text-warn" : ""}`}>
        {formatElapsed(clock)}
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        {over ? (totalMs !== null && ms >= totalMs ? "Time's up" : allDone ? "Done" : "Stopped") : wod.format === "time" ? (best ? "" : "Counting up") : wod.format === "amrap" ? "left" : `Minute ${minute + 1} of ${wod.minutes}`}
      </p>
      {best && !over && (
        <p className="mx-auto mt-2 flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-sm tabular-nums">
          <span className="text-amber-500"><TrophyIcon size={14} /></span>To beat: <span className="font-semibold">{formatWodResult(best.wod, best.result)}</span>
        </p>
      )}

      {wod.format === "time" && step && (
        <>
          <button onClick={mark} disabled={over} className="mt-5 flex min-h-48 flex-1 flex-col items-center justify-center rounded-3xl bg-accent px-4 py-6 text-center text-white active:bg-accent-strong">
            <span className="text-sm font-medium opacity-90">{wod.rounds > 1 ? `Round ${step.round + 1} of ${wod.rounds}` : `Part ${Math.min(marks.length + 1, steps.length)} of ${steps.length}`}</span>
            <span className="mt-1 text-6xl font-bold tabular-nums">{step.amount}</span>
            <span className="mt-1 text-2xl font-bold">{step.move.name}</span>
            {step.move.kg !== null && <span className="text-lg opacity-90">{formatKg(step.move.kg)} kg</span>}
            <span className="mt-5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold">{marks.length + 1 >= steps.length ? "Tap to finish" : "Tap when done"}</span>
          </button>
          <p className="mt-3 text-center text-sm text-muted" aria-label="Next">
            {steps[marks.length + 1] ? <>Next: <span className="font-semibold text-fg">{steps[marks.length + 1]!.amount} {steps[marks.length + 1]!.move.name.toLowerCase()}</span></> : "Last one"}
          </p>
          <div aria-hidden="true" className="mt-3 flex gap-1">
            {steps.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < marks.length ? "bg-good" : i === marks.length ? "bg-accent" : "bg-surface-2"}`} />)}
          </div>
        </>
      )}

      {wod.format === "amrap" && (
        <>
          <button onClick={mark} disabled={over} aria-label={`Round ${marks.length + 1} done`} className="mt-5 flex min-h-48 flex-1 flex-col items-center justify-center rounded-3xl bg-accent px-4 py-6 text-center text-white active:bg-accent-strong">
            <span key={marks.length} className="celebrate-card text-7xl font-bold leading-none tabular-nums">{marks.length}</span>
            <span className="mt-2 text-lg font-semibold">{marks.length === 1 ? "round" : "rounds"}</span>
            <span className="mt-5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold">Tap after each round</span>
          </button>
          <p aria-label="One round" className="mt-3 text-center font-semibold">{movesLine(wod)}</p>
          <p className="mt-1 text-center text-sm tabular-nums text-muted">{lastLap !== null ? `Last round ${formatElapsed(lastLap)}` : "\u00a0"}</p>
        </>
      )}

      {wod.format === "emom" && (
        <>
          <section aria-label="This minute" className="mt-5 flex min-h-48 flex-1 flex-col justify-center gap-3 rounded-3xl bg-surface px-5 py-6">
            {minuteMoves(wod, minute).map((m, i) => (
              <p key={i} className="flex items-baseline gap-3 text-2xl">
                <span className="min-w-14 text-right text-4xl font-bold tabular-nums text-accent">{moveAmount(wod, m, 0)}</span>
                <span className="min-w-0 flex-1 font-semibold">{m.name}</span>
                {m.kg !== null && <span className="text-lg text-muted">{formatKg(m.kg)} kg</span>}
              </p>
            ))}
          </section>
          <p className="mt-3 text-center text-sm text-muted">
            {wod.alternate && minute + 1 < wod.minutes! ? `Next minute: ${minuteMoves(wod, minute + 1).map((m) => `${moveAmount(wod, m, 0)} ${m.name.toLowerCase()}`).join(", ")}` : "Rest until the clock starts over"}
          </p>
          <div aria-hidden="true" className="mt-3 flex gap-0.5">
            {Array.from({ length: wod.minutes! }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < minute || over ? "bg-good" : i === minute ? "bg-accent" : "bg-surface-2"}`} />)}
          </div>
        </>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        {over ? (
          <Button className="col-span-2" onClick={() => setResultOpen(true)}><span className="inline-flex items-center gap-2"><CheckIcon />Enter result</span></Button>
        ) : (
          <>
            {wod.format === "emom" ? <Button variant="secondary" onClick={() => void discard()}>Discard</Button> : <Button variant="secondary" disabled={!marks.length} onClick={() => void set({ marks: marks.slice(0, -1) })}>Undo tap</Button>}
            <Button variant="secondary" onClick={() => { setResultOpen(true); void set({ stoppedAt: Date.now() }); }}>Stop</Button>
          </>
        )}
      </div>

      {((over && resultOpen) || !mine) && (
        <WodResultSheet
          wod={wod}
          title={allDone || (totalMs !== null && ms >= totalMs) ? `${wod.name} done` : "Stop here?"}
          initial={{
            seconds,
            rounds: wod.format === "amrap" ? marks.length : wod.format === "emom" ? (over && ms >= totalMs! ? wod.minutes! : Math.floor(ms / 60_000)) : 0,
            reps: 0,
            parts: wod.format === "time" && !allDone && mine ? marks.length : null,
            splits,
          }}
          notes={null}
          onSave={save}
          onClose={() => {
            // Swiped away with time left: carry on. The clock never stopped, as in the gym.
            if (mine?.stoppedAt) void set({ stoppedAt: null });
            else if (allDone) void set({ marks: marks.slice(0, -1) });
            else setResultOpen(false);
          }}
          closeLabel={mine?.stoppedAt ? "Keep going" : allDone ? "Not done yet" : null}
          onDiscard={() => void discard()}
        />
      )}
    </Page>
  );
}

const Page = ({ children }: { children: ReactNode }) => <main className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top))] max-w-md flex-col px-4 pb-28 pt-4">{children}</main>;

/** Beeps for the last three seconds before a start, and a chime at the start, each new minute and the end. */
function useClockSounds(wod: LoggedWod, second: number | null, over: boolean) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    const before = last.current;
    last.current = second;
    if (second === null || before === null || second === before) return;
    const total = wod.format === "time" ? Infinity : wod.minutes! * 60;
    const toStart = second < 0 ? -second : wod.format === "emom" ? 60 - (second % 60) : total - second;
    if (over ? second >= total : second === 0 || (wod.format === "emom" && second % 60 === 0)) playChime();
    else if (!over && toStart <= 3) playWarning();
  }, [second, over, wod.format, wod.minutes]);
}
