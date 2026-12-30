import { formatClock, yogaSeconds, type SessionPart, type YogaStep } from "@liftlog/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { db } from "../data/db";
import { DONE, isCalmStyle, lineFor, LISTEN, poseName, READY, spokenFor, stayLine } from "../data/yoga-plan";
import { GUIDE_LABEL, GUIDES, guideBy, logYoga, yogaAt, yogaRun, type GuideBy, type YogaRun } from "../data/yoga-run";
import { confirmDialog } from "../dialog";
import { YogaFigure } from "../exercise-animation/YogaFigure";
import { ChevronDown } from "../icons";
import { choices, SheetSelect } from "../sheet";
import { useWakeLock } from "../workout/useWakeLock";
import { hush, playBowl, primeGuide, speak, useGuideTrouble, type Lines } from "../workout/voice";

const IN = 4000, OUT = 6000, MOVE = 5500;
/** Six calm breaths a minute, a little longer out than in. In a sun salutation each move is half a breath, and then there is a little pause. */
function breathOf(move: YogaStep["breath"], into: number, all: number, lead: number) {
  const half = (t: number, up: boolean) => (up ? -1 : 1) * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
  return (ms: number): { value: number; up: boolean } => {
    if (move) {
      const up = move === "in", from = up ? -1 : 1;
      // A small breath of one's own while the next move is said.
      if (ms < into) return { value: from * (0.7 + 0.3 * Math.cos((2 * Math.PI * ms) / into)), up };
      return { value: half((ms - into) / Math.min(all - into, MOVE), up), up };
    }
    if (ms < lead) return { value: half(ms / lead, false), up: false };
    const t = Math.max(0, ms - lead) % (IN + OUT), up = t < IN;
    return { value: up ? half(t / IN, true) : half((t - IN) / OUT, false), up };
  };
}

/** A guided yoga session, saved pose by pose. */
export function YogaPlayer({ part, run, by, onEnd }: { part: SessionPart; run: YogaRun; by: GuideBy; onEnd: (seconds: number) => Promise<void> }) {
  const y = part.yoga!, calm = isCalmStyle(y.style);
  return (
    <GuidedPlayer
      name={part.name} steps={y.steps} calm={calm} run={run} by={by} onEnd={onEnd} onGuide={(g) => void guideBy.set(g, db)}
      words={{ lines: "voice", ready: READY[calm ? "calm" : "active"], done: DONE, line: lineFor, spoken: spokenFor, stay: stayLine, skip: "Skip this pose", stop: "Stop yoga", saved: "The poses you have done are saved.", unsaved: "No pose is done yet, so nothing is saved." }}
      onChange={(patch) => yogaRun.set({ ...run, ...patch }, db)} onStep={(done) => logYoga(db, run, part, done)}
    />
  );
}

type Clock = Pick<YogaRun, "startedAt" | "startsAt" | "pausedAt" | "skipped">;
interface Words { lines: Lines; ready: string; done: string; line: (s: YogaStep, before?: YogaStep) => string; spoken: (s: YogaStep, before?: YogaStep) => string; stay: (s: YogaStep) => string; skip: string; stop: string; saved: string; unsaved: string }

/** Yoga or stretching that moves on by itself, and says what comes next in time to get there. Nothing has to be tapped. `onStep` is told how many steps are over. */
export function GuidedPlayer({ name, steps, calm, run, by, words, onGuide, onChange, onStep, onEnd }: { name: string; steps: YogaStep[]; calm: boolean; run: Clock; by: GuideBy; words: Words; onGuide: (by: GuideBy) => void; onChange: (patch: Partial<Clock>) => Promise<void>; onStep: (done: number) => Promise<void>; onEnd: (seconds: number, done: number) => Promise<void> }) {
  useWakeLock();
  const y = useMemo(() => ({ steps }), [steps]);
  const voice = by === "voice";
  const [clock, setNow] = useState(() => Date.now());
  const paused = run.pausedAt !== null;
  useEffect(() => {
    if (paused) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [paused, run.startsAt]);
  const ms = (run.pausedAt ?? clock) - run.startsAt;
  const at = yogaAt(y, Math.max(0, ms));
  const waiting = ms < 0, over = at === null;
  const index = at?.index ?? y.steps.length;
  const step = y.steps[Math.min(index, y.steps.length - 1)]!, before = y.steps[index - 1], next = y.steps.slice(index + 1).find((s) => s.slug !== step.slug || !!s.other !== !!step.other || s.breath);
  const move = step.breath, into = step.into * 1000, all = into + step.hold * 1000;
  // Held after a breath in: out on the way into it.
  const lead = !move && before?.breath === "in" ? into : 0;
  const breath = useMemo(() => breathOf(move, into, all, lead), [move, into, all, lead]);
  const starts = run.startsAt + yogaSeconds({ steps: y.steps.slice(0, index) }) * 1000, { pausedAt } = run;
  const elapsed = useCallback(() => Math.max(0, (pausedAt ?? Date.now()) - starts), [pausedAt, starts]);
  const breathe = useCallback(() => breath(elapsed()).value, [breath, elapsed]);
  // The figure stays in the pose before while the next one is said, and goes into it after that.
  const listen = before ? Math.min(LISTEN * 1000, into) : 0;
  const listening = !!before && !waiting && !!at && at.intoMs < listen;
  const now = useCallback(() => (listening ? Infinity : Math.max(0, elapsed() - listen)), [listening, elapsed, listen]);

  // Every pose is saved as it ends, so nothing is lost if the app is closed.
  const ended = useRef(false);
  useEffect(() => {
    void (async () => {
      if (index > 0) await onStep(index);
      if (!over || ended.current) return;
      ended.current = true;
      if (by !== "off") playBowl(2);
      if (voice) void speak(words.done, 2, words.lines);
      await onEnd(Math.max(1, Math.min(yogaSeconds(y), Math.round((Date.now() - run.startedAt) / 1000))), index);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a pose ends
  }, [index, over]);

  // The guide: a bell and the next pose when it is time to move, and a word halfway through a long hold.
  const said = useRef("");
  const half = !!at && !step.breath && step.hold >= 20 && at.intoMs > (step.into + step.hold * 0.4) * 1000;
  const key = waiting ? "ready" : `${index}${half ? "+" : ""}`;
  useEffect(() => {
    if (paused || over || said.current === key) return;
    said.current = key;
    if (by === "off") return;
    if (waiting) { if (voice) void speak(words.ready, 1, words.lines); return; }
    if (half) { if (voice) void speak(words.stay(step), 0, words.lines); return; }
    const bowl = !step.breath || by === "bell";
    if (bowl) playBowl();
    // The bowl first, and then the voice.
    if (voice) void speak(words.spoken(step, before), bowl ? 1.6 : 0, words.lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words are the same all through a session
  }, [key, paused, over, waiting, half, by, voice, step, before]);
  // The last words may still be said when this closes.
  useEffect(() => () => { if (!ended.current) hush(); }, []);
  const trouble = useGuideTrouble();

  const set = onChange;
  const pause = () => {
    if (!paused) { hush(); return void set({ pausedAt: Date.now() }); }
    if (by !== "off") primeGuide(voice, words.lines);
    void set({ startsAt: run.startsAt + (Date.now() - run.pausedAt!), pausedAt: null });
  };
  const jump = (by: number, skipped = run.skipped) => { hush(); void set({ startsAt: run.startsAt - by, skipped }); };
  const skip = () => { if (waiting) jump(-ms, run.skipped); else if (at) jump(at.leftMs, at.intoMs < (step.into + step.hold * 0.5) * 1000 ? [...new Set([...run.skipped, index])] : run.skipped); };
  const back = () => {
    if (!at) return;
    const first = at.intoMs < 3000 && index > 0 ? index - 1 : index;
    jump(-(at.intoMs + (first < index ? (y.steps[first]!.into + y.steps[first]!.hold) * 1000 : 0)), run.skipped.filter((i) => i < first));
  };
  async function stop() {
    const was = run.pausedAt, asked = Date.now();
    if (was === null) await set({ pausedAt: asked });
    hush();
    if (await confirmDialog({ title: "Stop here?", message: index > 0 ? words.saved : words.unsaved, confirmLabel: words.stop })) {
      ended.current = true;
      await onStep(index);
      return onEnd(index > 0 ? Math.max(1, Math.round(((was ?? asked) - run.startsAt) / 1000)) : 0, index);
    }
    if (was === null) await set({ startsAt: run.startsAt + (Date.now() - asked), pausedAt: null });
  }

  const total = yogaSeconds(y), gone = Math.min(total, Math.max(0, ms / 1000));
  const holding = !!at && at.intoMs >= into;
  const { up } = breath(at?.intoMs ?? 0);
  const small = "flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 active:bg-border disabled:opacity-30";
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={name} className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-bg">
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <header className="flex items-center justify-between gap-3">
          <button onClick={() => void stop()} className="min-h-11 shrink-0 pr-3 font-semibold text-accent">Stop</button>
          <span className="truncate text-sm text-muted">{waiting || step.block === step.name ? name : step.block}</span>
          <SheetSelect label="Guide" title="What guides you" sections={[{ items: choices(GUIDES, by, (g) => GUIDE_LABEL[g]) }]} onSelect={(g) => { hush(); if (g !== "off") primeGuide(g === "voice", words.lines); onGuide(g); }} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-accent">{GUIDE_LABEL[by]}<ChevronDown /></SheetSelect>
        </header>
        <Progress y={y} gone={gone} />
        <p className="mt-1.5 text-center text-sm tabular-nums text-muted"><span role="timer" aria-label="Time left">{formatClock(Math.ceil(total - gone))}</span> left</p>
        {trouble && by !== "off" && <p role="status" className="mt-1 text-center text-sm font-semibold text-accent">The sound didn't start. Tap pause and then play to try again.</p>}

        <YogaFigure step={listening ? before : step} wait={listening ? 0 : listen / 1000} at={listening ? index - 1 : index} now={now} breathe={breathe} paused={paused || waiting} className="mt-1 min-h-40 flex-1" />

        <section aria-label="Now" className="flex min-h-44 flex-col items-center pt-2 text-center">
          <h1 className="text-[1.7rem] font-bold leading-tight">{waiting ? "Get ready" : poseName(step)}</h1>
          <p className="mt-0.5 min-h-5 text-sm font-semibold text-accent">{waiting ? `First: ${poseName(step)}` : step.other ? (step.breath ? "Other foot" : "Other side") : ""}</p>
          <p className="mt-1 line-clamp-3 min-h-12 max-w-80 text-muted">{waiting ? "Put the phone where you can see or hear it. You don't need to touch it." : half ? words.stay(step) : words.line(step, before)}</p>
          <p aria-hidden="true" className="mt-auto flex h-9 items-center gap-3 pt-1">
            {paused ? <span className="text-lg font-semibold">Paused</span> : waiting ? <span className="text-3xl font-bold tabular-nums">{Math.ceil(-ms / 1000)}</span> : (
              <>
                <span className={`font-semibold ${step.breath ? "text-xl text-fg" : "text-muted"}`}>{listening ? "Listen" : !holding ? "Take your time" : up ? "Breathe in" : "Breathe out"}</span>
                {!calm && !step.breath && holding && <span className="text-2xl font-bold tabular-nums">{Math.ceil(at.leftMs / 1000)}</span>}
              </>
            )}
          </p>
        </section>

        <div className="mt-3 flex items-center justify-center gap-7">
          <button aria-label="Back" disabled={!at || waiting} onClick={back} className={small}><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 5v14l-11-7zM5 5h2.5v14H5z" /></svg></button>
          <button aria-label={paused ? "Go on" : "Pause"} onClick={pause} className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-white active:bg-accent-strong"><svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{paused ? <path d="M8 5l11 7-11 7z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}</svg></button>
          <button aria-label={waiting ? "Start now" : words.skip} onClick={skip} className={small}><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5v14l11-7zM16.5 5H19v14h-2.5z" /></svg></button>
        </div>
        <p className="mt-3 min-h-5 truncate text-center text-sm text-muted">{next && !waiting ? <>Next: <span className="font-medium">{poseName(next)}{next.other && !next.breath ? ", other side" : ""}</span></> : ""}</p>
      </div>
    </div>,
    document.body,
  );
}

/** The blocks of the session, each as long as it takes. */
function Progress({ y, gone }: { y: { steps: YogaStep[] }; gone: number }) {
  const blocks = useMemo(() => {
    const out: { name: string; from: number; seconds: number }[] = [];
    let n = 0;
    for (const s of y.steps) {
      const b = out.at(-1), seconds = s.into + s.hold;
      if (b?.name === s.block) b.seconds += seconds;
      else out.push({ name: s.block, from: n, seconds });
      n += seconds;
    }
    return out;
  }, [y.steps]);
  return (
    <div aria-hidden="true" className="mt-1.5 flex gap-1">
      {blocks.map((b) => (
        <span key={b.from} className="h-1.5 overflow-hidden rounded-full bg-surface-2" style={{ flex: b.seconds }}>
          <span className="block h-full rounded-full bg-good" style={{ width: `${Math.max(0, Math.min(1, (gone - b.from) / b.seconds)) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}
