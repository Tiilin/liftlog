import { moveLine, circuitPhases, formatElapsed, type Circuit, type CircuitPhase, type SessionPart } from "@liftlog/shared";
import { useEffect, useRef, useState } from "react";
import { db } from "../data/db";
import { circuitRun, endCircuit, logCircuit, phaseAt, type CircuitRun } from "../data/sessions";
import { confirmDialog } from "../dialog";
import { Button } from "../ui";
import { playChime, playWarning, unlockAudio } from "../workout/sound";
import { useWakeLock } from "../workout/useWakeLock";

const DOUBLE_TAP_MS = 700;

/** A circuit in progress: what to do now, what comes next, and the clock or one big button. */
export function CircuitClock({ part, run }: { part: SessionPart; run: CircuitRun }) {
  useWakeLock();
  const c = part.circuit!;
  const [now, setNow] = useState(() => Date.now());
  const paused = run.pausedAt !== null;
  useEffect(() => {
    if (paused) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
  }, [paused, run.startsAt, run.restUntil]);
  const set = (patch: Partial<CircuitRun>) => circuitRun.set({ ...run, ...patch }, db);
  const props = { c, run, part, now: run.pausedAt ?? now, set };
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top))] max-w-md flex-col px-4 pb-28 pt-4">
      {c.clock ? <ByClock {...props} /> : <ByReps {...props} />}
    </main>
  );
}

interface Props { c: Circuit; part: SessionPart; run: CircuitRun; now: number; set: (patch: Partial<CircuitRun>) => Promise<void> }

async function stop(run: CircuitRun, part: SessionPart, steps: number) {
  if (steps > 0 && !(await confirmDialog({ title: "Stop the circuit?", message: "What you have done so far is kept.", confirmLabel: "Stop here" }))) return;
  await endCircuit(db, run, part, steps);
}

const Round = ({ c, round }: { c: Circuit; round: number }) => (
  <>
    <p className="text-center text-lg font-bold">Round {round + 1} of {c.rounds}</p>
    <div aria-hidden="true" className="mt-2 flex gap-1">
      {Array.from({ length: c.rounds }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < round ? "bg-good" : i === round ? "bg-accent" : "bg-surface-2"}`} />)}
    </div>
  </>
);

/** The round's exercises, with the one now marked. */
function Moves({ c, at, resting }: { c: Circuit; at: number; resting: boolean }) {
  return (
    <ol aria-label="This round" className="mt-4 overflow-hidden rounded-2xl bg-surface text-sm">
      {c.moves.map((m, i) => (
        <li key={i} aria-current={i === at ? "step" : undefined} className={`flex justify-between gap-3 px-4 py-2 ${i === at ? "bg-accent/15 font-semibold" : i < at ? "text-muted line-through" : ""}`}>
          <span>{m.name}{i === at && resting ? <span className="font-normal text-muted"> next</span> : ""}</span>
          <span className="shrink-0 tabular-nums text-muted">{moveLine(c, i)}</span>
        </li>
      ))}
    </ol>
  );
}

function ByClock({ c, part, run, now, set }: Props) {
  const phases = circuitPhases(c);
  const ms = now - run.startsAt;
  const at = ms < 0 ? null : phaseAt(c, ms);
  const over = ms >= 0 && at === null;
  const phase: CircuitPhase | undefined = at ? phases[at.index] : undefined;
  /** Exercises finished so far. */
  const steps = over ? phases.filter((p) => p.kind === "work").length : phases.slice(0, at?.index ?? 0).filter((p) => p.kind === "work").length;
  const left = ms < 0 ? -ms : (at?.leftMs ?? 0);
  const second = Math.ceil(left / 1000);

  // Every exercise is saved as it ends, so nothing is lost if the app is closed.
  useEffect(() => {
    if (over) void endCircuit(db, run, part, steps);
    else if (steps > 0) void logCircuit(db, run.workoutId, part, steps);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when an exercise ends
  }, [steps, over]);

  const heard = useRef<{ key: string; second: number } | null>(null);
  const key = over ? "over" : String(at?.index ?? -1);
  useEffect(() => {
    const before = heard.current;
    heard.current = { key, second };
    if (!before || run.pausedAt !== null) return;
    if (before.key !== key) playChime();
    else if (before.second !== second && second <= 3 && second > 0) playWarning();
  }, [key, second, run.pausedAt]);

  const paused = run.pausedAt !== null;
  const pause = () => {
    unlockAudio();
    void (paused ? set({ startsAt: run.startsAt + (Date.now() - run.pausedAt!), pausedAt: null }) : set({ pausedAt: Date.now() }));
  };
  const jump = (by: number) => { unlockAudio(); void set({ startsAt: run.startsAt - by }); };
  const back = () => {
    if (!at) return;
    const before = at.intoMs < 2000 && at.index > 0 ? phases[at.index - 1]!.seconds * 1000 : 0;
    jump(-(at.intoMs + before));
  };

  const work = phase?.kind === "work";
  // Resting, the next exercise is what matters.
  const next = ms < 0 ? phases[0] : phases.slice((at?.index ?? 0) + 1).find((p) => p.kind === "work");
  const show = work ? phase : next;
  const move = show && c.moves[show.move];
  const share = phase && at ? at.intoMs / (phase.seconds * 1000) : 0;
  return (
    <>
      <Round c={c} round={(work ? phase : (next ?? phase))?.round ?? 0} />
      <section aria-label="Now" className={`relative mt-5 flex min-h-64 flex-1 flex-col items-center justify-center overflow-hidden rounded-3xl px-4 py-6 text-center ${work ? "bg-accent text-white" : "bg-surface"}`}>
        <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 ${work ? "bg-black/15" : "bg-surface-2"}`} style={{ height: `${share * 100}%` }} />
        <span className="relative text-lg font-semibold">{paused ? "Paused" : ms < 0 ? "Get ready" : work ? "Work" : phase?.kind === "round" ? "Round done, rest" : "Rest"}</span>
        <span role="timer" aria-label="Seconds left" className="relative text-[7rem] font-bold leading-none tabular-nums">{second >= 60 ? formatElapsed(left + 999) : second}</span>
        <span className="relative mt-3 text-2xl font-bold">{!work && <span className="font-medium text-muted">Next: </span>}{move?.name}</span>
        {show && moveLine(c, show.move) && <span className="relative opacity-90">{moveLine(c, show.move)}</span>}
      </section>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <Button variant="secondary" disabled={!at} onClick={back}>Back</Button>
        <Button variant="secondary" onClick={pause}>{paused ? "Go on" : "Pause"}</Button>
        <Button variant="secondary" onClick={() => jump(left)}>Skip</Button>
      </div>
      <Moves c={c} at={show?.move ?? 0} resting={!work} />
      <Button variant="ghost" onClick={() => void stop(run, part, steps)} className="mt-1">Stop circuit</Button>
    </>
  );
}

function ByReps({ c, part, run, now, set }: Props) {
  const total = c.rounds * c.moves.length;
  const round = Math.floor(run.step / c.moves.length);
  const at = run.step % c.moves.length;
  const restMs = run.restUntil === null ? 0 : run.restUntil - now;
  const resting = restMs > 0;
  const last = useRef(0);
  const second = Math.ceil(restMs / 1000);
  const heard = useRef(0);
  useEffect(() => {
    const before = heard.current;
    heard.current = second;
    if (before > 0 && second <= 0) playChime();
    else if (second > 0 && second <= 3 && second !== before) playWarning();
  }, [second]);

  async function done() {
    const t = Date.now();
    if (t - last.current < DOUBLE_TAP_MS) return;
    last.current = t;
    unlockAudio();
    if (resting) return set({ restUntil: null });
    const step = run.step + 1;
    if (step >= total) return endCircuit(db, run, part, step);
    await logCircuit(db, run.workoutId, part, step);
    await set({ step, restUntil: step % c.moves.length === 0 && c.between > 0 ? t + c.between * 1000 : null });
  }
  const move = c.moves[at]!;
  return (
    <>
      <Round c={c} round={round} />
      <p role="timer" aria-label="Elapsed time" className="mt-2 text-center text-sm tabular-nums text-muted">{formatElapsed(Math.max(0, now - run.startedAt))}</p>
      <button onClick={() => void done()} className={`mt-4 flex min-h-64 flex-1 flex-col items-center justify-center rounded-3xl px-4 py-6 text-center ${resting ? "bg-surface active:bg-surface-2" : "bg-accent text-white active:bg-accent-strong"}`}>
        {resting ? (
          <>
            <span className="text-lg font-semibold">Round done, rest</span>
            <span className="text-[6rem] font-bold leading-none tabular-nums">{second >= 60 ? formatElapsed(restMs + 999) : second}</span>
            <span className="mt-3 text-xl font-bold"><span className="font-medium text-muted">Next: </span>{move.name}</span>
            <span className="mt-4 rounded-full bg-surface-2 px-4 py-1.5 text-sm font-semibold">Tap to start now</span>
          </>
        ) : (
          <>
            <span className="text-6xl font-bold tabular-nums">{move.amount}{move.unit === "s" && <span className="text-3xl"> s</span>}</span>
            <span className="mt-2 text-2xl font-bold">{move.name}</span>
            {move.kg !== null && <span className="text-lg opacity-90">{move.kg} kg</span>}
            <span className="mt-5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold">{run.step + 1 >= total ? "Tap to finish" : "Tap when done"}</span>
          </>
        )}
      </button>
      <Moves c={c} at={at} resting={resting} />
      <Button variant="ghost" onClick={() => void stop(run, part, run.step)} className="mt-3">Stop circuit</Button>
    </>
  );
}
