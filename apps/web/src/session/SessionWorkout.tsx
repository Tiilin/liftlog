import { circuitLine, itemAmount, moveLine, partResult, formatElapsed, formatWodResult, isLinkedToNext, isTaggedFriend, isWorkingSet, supersetPositions, wodFormatLine, workoutPartners, type PartnerSet, type SessionPart, type Wod, type WodLevel, type Workout, type WorkoutExercise, type WorkoutSession } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { db } from "../data/db";
import { dailyWod } from "../data/daily-wod";
import { setWorkoutPartners } from "../data/partners";
import { finishPageFacts } from "../data/finish-page";
import { clearTimer } from "../data/rest";
import { completePart } from "../data/prefill";
import { workoutSteps } from "../data/progression";
import { dismissFinishSummary, saveFinishSummary, workoutRewards } from "../data/rewards";
import { cancelSessionWod, circuitRun, nextPart, openPart, partLine, patchPart, saveSessionWod, secondsSince, setUnfolded, showPart, startCircuit, startSessionWod } from "../data/sessions";
import { useRewards, useShowRpe, useWeeklyGoal } from "../data/settings";
import { requestSync } from "../data/sync";
import { useToday } from "../data/today";
import { LEVEL_LABEL, levelOf, levelsOf, versionLine, wodAt, wodLevel } from "../data/wod-levels";
import { bestAttempt, builtIn, GET_READY, wodAttempts } from "../data/wods";
import { addExercises, countIncompleteSets, discardWorkout, finishWorkout, listSets, listWorkoutExercises } from "../data/workouts";
import { alertDialog, confirmDialog } from "../dialog";
import { useFriendsToTag } from "../friends/store";
import { CheckIcon, ChevronDown, InfoIcon, TrophyIcon } from "../icons";
import { navigate } from "../router";
import { Button, StatusBarFill } from "../ui";
import { ActiveWod } from "../wod/ActiveWod";
import { MoveText, Segments } from "../wod/parts";
import { ExerciseBlock, type ExerciseFriend } from "../workout/ExerciseBlock";
import { ExercisePicker } from "../workout/ExercisePicker";
import { PartnerPicker } from "../workout/PartnerPicker";
import { PlaceChip } from "../workout/PlaceChip";
import { usePartnerLastSets } from "../workout/usePartnerLastSets";
import { playChime, playWarning, unlockAudio } from "../workout/sound";
import { useWakeLock } from "../workout/useWakeLock";
import { AddToWorkout } from "./AddToWorkout";
import { guideBy, startYoga, yogaRun } from "../data/yoga-run";
import { primeGuide } from "../workout/voice";
import { YogaOutline } from "./YogaOptions";
import { YogaPlayer } from "./YogaPlayer";
import { CircuitClock } from "./CircuitClock";
import { LIST_TEXT, PartIcon, useDailyWod, WodPicker } from "./parts";

/** A workout made of parts: you are on one of them, and each can be folded and unfolded in any order. */
export function SessionWorkout({ workout, session }: { workout: Workout; session: WorkoutSession }) {
  useWakeLock();
  const run = useLiveQuery(() => circuitRun.get(db), []);
  const yogaNow = useLiveQuery(() => yogaRun.get(db), []);
  const open = useLiveQuery(() => openPart.get(db), []);
  const exercises = useLiveQuery(() => listWorkoutExercises(db, workout.id), [workout.id]);
  const done = useLiveQuery(async () => {
    const out: Record<string, number> = {};
    for (const we of await listWorkoutExercises(db, workout.id)) if (we.partId) out[we.partId] = (out[we.partId] ?? 0) + (await listSets(db, we.id)).filter(isWorkingSet).length;
    return out;
  }, [workout.id]);
  const names = useLiveQuery(async () => new Map((await db.exercises.bulkGet((exercises ?? []).map((e) => e.exerciseId))).flatMap((e) => (e ? [[e.id, e.name] as const] : []))), [exercises]);
  const rewardsOn = useRewards();
  const weeklyGoal = useWeeklyGoal();
  const daily = useDailyWod();
  // Known before the player opens, or someone who chose silence would hear the voice start.
  const by = useLiveQuery(() => guideBy.get(db), []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const partners = useFriendsToTag(workout.userId);
  const tagged = workoutPartners(workout);
  const tagFriends = tagged.filter(isTaggedFriend);
  const lastTogether = usePartnerLastSets(workout, tagFriends, exercises);
  const friends = tagFriends.map((f) => ({ ...f, last: lastTogether?.get(f.userId) }));
  const { parts } = session;
  const mine = open?.workoutId === workout.id ? open : null;
  const current = mine ? parts.find((p) => p.id === mine.partId) ?? null : nextPart(parts);
  const currentId = current?.id;
  const known = open !== undefined;
  // The clock of a part starts when it is first shown.
  useEffect(() => {
    if (known && !mine && currentId) void showPart(db, workout.id, currentId);
  }, [known, mine, currentId, workout.id]);
  /** The part to bring into view once it is unfolded. */
  const coming = useRef<string | null>(null);
  useEffect(() => {
    if (!coming.current || coming.current !== mine?.partId) return;
    document.getElementById(`part-${coming.current}`)?.scrollIntoView({ block: "start" });
    coming.current = null;
  }, [mine]);
  if (run === undefined || yogaNow === undefined || by === undefined || !known || !exercises || !done || !names) return null;

  const wodPart = parts.find((p) => p.kind === "wod" && !p.state);
  if (workout.wod && !workout.wod.result && wodPart)
    return <ActiveWod workout={workout} wod={workout.wod} within={{ onSave: async (w, r, notes) => { await saveSessionWod(db, workout, wodPart.id, w, r, notes); await go(wodPart.id); }, onCancel: () => cancelSessionWod(db, workout.id) }} />;
  const circuit = run?.workoutId === workout.id ? parts.find((p) => p.id === run.partId) : undefined;
  if (run && circuit?.circuit) return <CircuitClock part={circuit} run={run} />;

  const yoga = yogaNow?.workoutId === workout.id ? parts.find((p) => p.id === yogaNow.partId) : undefined;
  if (yogaNow && yoga?.yoga && !yoga.state)
    return <YogaPlayer part={yoga} run={yogaNow} by={by} onEnd={async (seconds) => {
      if (seconds) await patchPart(db, workout.id, yoga.id, { state: "done", seconds });
      await yogaRun.clear(db);
      if (seconds) await go(yoga.id);
    }} />;

  const unfolded = new Set(mine?.unfolded);
  const allOpen = parts.every((p) => unfolded.has(p.id));
  const toggle = (p: SessionPart) => {
    if (unfolded.has(p.id)) return setUnfolded(db, workout.id, (was) => was.filter((id) => id !== p.id));
    // Opening one that is left to do means going on with it. Looking at a finished one doesn't.
    return p.id === currentId || p.state === "done" ? setUnfolded(db, workout.id, (was) => [...was, p.id]) : showPart(db, workout.id, p.id);
  };
  /** On to what is left after this part. The finished one is folded. */
  async function go(after: string) {
    const fresh = (await db.workouts.get(workout.id))?.session?.parts ?? parts;
    const next = nextPart(fresh, after);
    coming.current = next?.id ?? null;
    await showPart(db, workout.id, next?.id ?? "", after);
    if (!next) window.scrollTo({ top: 0 });
  }
  async function end(part: SessionPart, state: "done" | "skipped") {
    const seconds = state === "done" && mine?.partId === part.id && part.kind !== "strength" ? secondsSince(mine.since) : null;
    // Done means all of it was done: what isn't ticked yet is taken as planned.
    if (state === "done" && part.kind === "strength") await completePart(db, workout, part.id);
    // A rest from the last set has no place in the next part.
    await clearTimer(db);
    await patchPart(db, workout.id, part.id, { state, ...(seconds ? { seconds } : {}), ...(state === "done" && part.items ? { ticked: part.items.map((_, i) => i) } : {}) });
    await go(part.id);
  }

  async function finish() {
    const sets = await countIncompleteSets(db, workout.id);
    // Sets ticked in a part nobody closed count as done too.
    const begun = (p: SessionPart) => !!done![p.id] || !!p.ticked?.length;
    const undone = parts.filter((p) => !p.state && !begun(p)).length;
    const say = [undone && `${undone} ${undone === 1 ? "part is" : "parts are"} left`, sets && `${sets} ${sets === 1 ? "set is" : "sets are"} not completed`].filter(Boolean);
    if (say.length && !(await confirmDialog({ title: "Finish anyway?", message: `${say.join(" and ")}. Only what you have done is saved.`, confirmLabel: "Finish workout" }))) return;
    await clearTimer(db);
    for (const p of parts) if (!p.state) await patchPart(db, workout.id, p.id, { state: begun(p) ? "done" : "skipped" });
    const rewards = rewardsOn ? await workoutRewards(db, workout) : null;
    if (rewards) await saveFinishSummary(db, { ...rewards, workoutId: workout.id, ready: false });
    const saved = await finishWorkout(db, workout.id);
    await openPart.clear(db);
    if (rewards) {
      const page = saved ? await finishPageFacts(db, workout.id, rewards, weeklyGoal).catch(() => null) : null;
      if (page) await saveFinishSummary(db, page);
      else await dismissFinishSummary(db);
    }
    requestSync();
    if (!saved) void alertDialog({ title: "Workout discarded", message: "Nothing was logged, so the workout was discarded." });
  }
  async function discard() {
    if (!(await confirmDialog({ title: "Discard this workout?", message: "Everything logged in it will be removed.", confirmLabel: "Discard workout", destructive: true }))) return;
    await clearTimer(db);
    await openPart.clear(db);
    await circuitRun.clear(db);
    await yogaRun.clear(db);
    await discardWorkout(db, workout.id);
    requestSync();
  }

  const left = parts.filter((p) => !p.state);
  return (
    <main className="mx-auto max-w-md pb-48">
      <StatusBarFill />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 border-b border-border bg-bg/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold">{session.name}</h1>
            <p className="text-sm tabular-nums text-muted" aria-label="Elapsed time">{formatElapsed(now - Date.parse(workout.startedAt))}</p>
          </div>
          <button onClick={() => void finish()} className="shrink-0 rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-white active:bg-emerald-600">Finish</button>
        </div>
        <div role="img" aria-label={`${parts.length - left.length} of ${parts.length} parts done`} className="mt-2.5 flex gap-1.5">
          {parts.map((p) => <span key={p.id} className={`h-1.5 flex-1 rounded-full ${p.state === "done" ? "bg-good" : p.id === currentId ? "bg-accent" : p.state ? "bg-border" : "bg-surface-2"}`} />)}
        </div>
      </header>

      <div className="flex flex-col gap-3 px-3 pt-3">
        <div className="flex items-center justify-between gap-3">
          <PlaceChip workout={workout} />
          {parts.length > 1 && <button onClick={() => void setUnfolded(db, workout.id, () => (allOpen ? [] : parts.map((p) => p.id)))} className="ml-auto min-h-10 shrink-0 px-1 text-sm font-semibold text-accent">{allOpen ? "Close all" : "Open all"}</button>}
        </div>
        {(partners.length > 0 || tagged.length > 0) && <PartnerPicker partners={partners} value={tagged} onChange={(p) => void setWorkoutPartners(db, workout.id, p).then(requestSync)} />}
        {left.length === 0 && (
          <section aria-label="All parts done" className="rounded-2xl bg-surface p-4 text-center">
            <p className="text-xl font-bold">That was everything</p>
            <p className="mt-1 text-sm text-muted">Tap a part to look at it again, or finish.</p>
            <Button className="mt-4" onClick={() => void finish()}>Finish workout</Button>
          </section>
        )}
        {parts.map((p) => {
          const exercisesHere = exercises.filter((e) => e.partId === p.id);
          const on = unfolded.has(p.id);
          const result = p.state === "done" ? partResult(p, workout, done[p.id] ?? 0) || "Done" : p.state === "skipped" ? "Skipped" : partLine(p, exercisesHere.map((e) => names.get(e.exerciseId) ?? ""), daily);
          const after = nextPart(parts, p.id);
          const onward = (label = "Done") => (
            <div className="mt-3">
              {p.state === "done"
                ? after && <Button onClick={() => void go(p.id)}>Next: {after.name}</Button>
                : <Button onClick={() => { unlockAudio(); void end(p, "done"); }}>{after ? `${label}, next: ${after.name}` : label}</Button>}
              {!p.state && <button onClick={() => void end(p, "skipped")} className="w-full py-3 text-sm font-semibold text-muted">Skip this part</button>}
            </div>
          );
          return (
            <section key={p.id} id={`part-${p.id}`} aria-label={p.name} className="scroll-mt-[calc(env(safe-area-inset-top)+6rem)]">
              <h2>
                <button onClick={() => void toggle(p)} aria-expanded={on} aria-label={`${p.name}${p.state ? `, ${p.state}` : ""}`} className={`flex w-full items-center gap-3 rounded-2xl px-3 text-left active:bg-surface-2 ${on ? "py-2" : "bg-surface py-3"}`}>
                  <PartIcon kind={p.kind} done={p.state === "done"} />
                  <span className="min-w-0 flex-1">
                    <span className={`block ${on ? "text-xl font-bold" : "font-semibold"}`}>{p.name}</span>
                    {!on && <span className="line-clamp-1 text-sm tabular-nums text-muted">{result}</span>}
                  </span>
                  {on && p.id === currentId && p.minutes && !p.state && mine && <span aria-label="Time in this part" className="shrink-0 text-sm tabular-nums text-muted">{formatElapsed(Math.max(0, now - mine.since))} / {p.minutes} min</span>}
                  <span className={`text-muted transition-transform motion-reduce:transition-none ${on ? "rotate-180" : ""}`}><ChevronDown /></span>
                </button>
              </h2>
              {/* Lists stay while folded, so that a countdown in one goes on. */}
              {(on || p.items) && <div hidden={!on} className="pt-1">
              {p.kind === "strength" ? (
                <><Sets workout={workout} exercises={exercisesHere} partId={p.id} friends={friends} />{onward()}</>
              ) : p.kind === "circuit" ? (
                p.state === "done" ? <><p className="mb-2 px-1 text-sm text-muted">{p.circuit?.clock ? "Add your reps if you counted them." : "Change a number if it went differently."}</p><Sets workout={workout} exercises={exercisesHere} partId={null} />{after && <Button className="mt-3" onClick={() => void go(p.id)}>Next: {after.name}</Button>}</> : <CircuitReady part={p} workout={workout}>{!p.state && <button onClick={() => void end(p, "skipped")} className="w-full py-3 text-sm font-semibold text-muted">Skip this part</button>}</CircuitReady>
              ) : p.yoga ? (
                p.state === "done" ? <><Held exercises={exercisesHere} names={names} />{after && <Button className="mt-3" onClick={() => void go(p.id)}>Next: {after.name}</Button>}</> : (
                  <>
                    <Button className="mb-4" onClick={() => { if (by !== "off") primeGuide(by === "voice"); void startYoga(db, workout.id, p.id); }}>Start yoga</Button>
                    <YogaOutline yoga={p.yoga} tone="bg-surface" onOpen={(id) => navigate(`/exercises/${id}`)} />
                    {!p.state && <button onClick={() => void end(p, "skipped")} className="w-full py-3 text-sm font-semibold text-muted">Skip this part</button>}
                  </>
                )
              ) : p.kind === "wod" ? (
                workout.wod?.result ? <WodDone workout={workout} next={after ? () => void go(p.id) : null} nextName={after?.name} /> : <WodReady workout={workout} part={p}>{!p.state && <button onClick={() => void end(p, "skipped")} className="w-full py-3 text-sm font-semibold text-muted">Skip this part</button>}</WodReady>
              ) : (
                <><p className="mb-3 px-1 text-sm text-muted">{LIST_TEXT[p.kind]}</p><Checklist workoutId={workout.id} part={p} />{onward()}</>
              )}
              </div>}
            </section>
          );
        })}
        <AddToWorkout workout={workout} exerciseIds={exercises.map((e) => e.exerciseId)} />
        <Button variant="ghost" onClick={() => void discard()} className="mt-4 text-danger">Discard workout</Button>
      </div>
    </main>
  );
}

/** Ordinary exercises with sets. `partId` null = a circuit's, where nothing is added. */
type Friend = Omit<ExerciseFriend, "last" | "line"> & { last?: { lines: Map<string, string>; sets: Map<string, PartnerSet[]> } };
function Sets({ workout, exercises, partId, friends = [] }: { workout: Workout; exercises: WorkoutExercise[]; partId: string | null; friends?: Friend[] }) {
  const showRpe = useShowRpe();
  const steps = useLiveQuery(() => workoutSteps(db, workout), [workout.id]);
  const [picking, setPicking] = useState(false);
  const positions = supersetPositions(exercises.map((x) => x.supersetGroup));
  return (
    <div className="flex flex-col gap-3">
      {steps && exercises.map((we, i) => (
        <ExerciseBlock key={we.id} we={we} showRpe={showRpe} superset={positions[i]} linkedToNext={isLinkedToNext(positions.map((p) => p.group), i)} hasNext={i < exercises.length - 1} step={partId ? (steps.get(we.exerciseId) ?? null) : null} friends={friends.map((f) => ({ ...f, last: f.last?.sets.get(we.exerciseId), line: f.last?.lines.get(we.exerciseId) }))} />
      ))}
      {partId && <Button variant="secondary" onClick={() => setPicking(true)}>+ Add exercises</Button>}
      {picking && (
        <ExercisePicker userId={workout.userId} onCancel={() => setPicking(false)} onAdd={(ids) => { setPicking(false); void addExercises(db, workout, ids, undefined, partId); }} />
      )}
    </div>
  );
}

/** The poses that were done, with the time in each. */
function Held({ exercises, names }: { exercises: WorkoutExercise[]; names: ReadonlyMap<string, string> }) {
  const rows = useLiveQuery(() => Promise.all(exercises.map(async (we) => ({ id: we.id, name: names.get(we.exerciseId) ?? "", set: (await listSets(db, we.id))[0] }))), [exercises, names]);
  return (
    <ul aria-label="Poses" className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
      {rows?.filter((r) => r.set?.completedAt).map((r) => <li key={r.id} className="flex justify-between gap-3 px-4 py-2.5"><span>{r.name}</span><span className="shrink-0 tabular-nums text-muted">{formatElapsed((r.set!.durationSeconds ?? 0) * 1000)}</span></li>)}
    </ul>
  );
}

/** Warm-up, skill and cool-down: tick off, in any order. A line with a time has a countdown of its own. */
function Checklist({ workoutId, part }: { workoutId: string; part: SessionPart }) {
  const items = part.items ?? [];
  const ticked = new Set(part.ticked ?? []);
  const [timer, setTimer] = useState<{ index: number; endsAt: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const bySlug = useLiveQuery(async () => new Map((await db.exercises.filter((e) => items.some((i) => i.slug === e.slug)).toArray()).map((e) => [e.slug, e.id])), [part.id]);
  const save = (next: ReadonlySet<number>) => void patchPart(db, workoutId, part.id, { ticked: [...next].sort((a, b) => a - b) });
  const toggle = (i: number) => {
    const next = new Set(ticked);
    if (!next.delete(i)) next.add(i);
    if (timer?.index === i) setTimer(null);
    save(next);
  };
  const left = timer ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : 0;
  const finished = useEffectEvent((index: number) => save(new Set([...ticked, index])));
  useEffect(() => {
    if (!timer) return;
    let before = 0;
    const t = setInterval(() => {
      const at = Date.now();
      const seconds = Math.ceil((timer.endsAt - at) / 1000);
      setNow(at);
      if (seconds > 0) {
        if (seconds <= 3 && seconds !== before) playWarning();
        before = seconds;
        return;
      }
      clearInterval(t);
      playChime();
      finished(timer.index);
      setTimer(null);
    }, 200);
    return () => clearInterval(t);
  }, [timer]);
  if (!items.length) return <p className="rounded-2xl bg-surface p-4 text-muted">Nothing planned here. Take the time you need.</p>;
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
      {items.map((item, i) => {
        const on = ticked.has(i);
        const seconds = item.unit === "reps" || item.amount === null ? 0 : item.amount * (item.unit === "min" ? 60 : 1);
        const id = item.slug && bySlug?.get(item.slug);
        const running = timer?.index === i;
        return (
          <li key={i} className="flex items-center gap-1 pr-2">
            <button role="checkbox" aria-checked={on} onClick={() => toggle(i)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${on ? "bg-good text-white" : "bg-surface-2"}`}>{on && <CheckIcon />}</span>
              <span className={`min-w-0 flex-1 ${on ? "text-muted" : ""}`}>{seconds === 0 && item.amount !== null && <span className="font-bold tabular-nums">{item.amount} </span>}{item.name}</span>
            </button>
            {seconds > 0 && !on && (
              <button
                aria-label={running ? `Stop timer, ${item.name}` : `Start ${itemAmount(item)}, ${item.name}`}
                onClick={() => { unlockAudio(); setNow(Date.now()); setTimer(running ? null : { index: i, endsAt: Date.now() + seconds * 1000 }); }}
                className={`min-h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold tabular-nums ${running ? "bg-accent text-white" : "bg-surface-2 text-accent"}`}
              >
                {running ? formatElapsed(left * 1000) : itemAmount(item)}
              </button>
            )}
            {id && <button aria-label={`How to do it: ${item.name}`} onClick={() => navigate(`/exercises/${id}`)} className="flex h-11 w-9 shrink-0 items-center justify-center text-muted"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2"><InfoIcon /></span></button>}
          </li>
        );
      })}
    </ul>
  );
}

function CircuitReady({ part, workout, children }: { part: SessionPart; workout: Workout; children: ReactNode }) {
  const c = part.circuit!;
  return (
    <>
      <p className="mb-2 px-1 text-sm font-medium text-accent">{circuitLine(c)}</p>
      <ol className="divide-y divide-border overflow-hidden rounded-2xl bg-surface">
        {c.moves.map((m, i) => (
          <li key={i}>
            <button onClick={() => navigate(`/exercises/${m.exerciseId}`)} className="flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2">
              <span className="w-4 text-sm tabular-nums text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 font-medium">{m.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-muted">{moveLine(c, i)}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-3">
        <Button disabled={!c.moves.length} onClick={() => { unlockAudio(); void startCircuit(db, workout.id, part, GET_READY); }}>Start circuit</Button>
        {children}
      </div>
    </>
  );
}

/** Pick the level, or another WOD, and go. */
function WodReady({ workout, part, children }: { workout: Workout; part: SessionPart; children: ReactNode }) {
  const today = useToday();
  const picked = wodLevel.use();
  const [choosing, setChoosing] = useState(false);
  const written = part.wod ? (builtIn(part.wod.id) ?? part.wod) : dailyWod(today);
  const attempts = useLiveQuery(() => wodAttempts(db, workout.userId, written.id), [workout.userId, written.id]);
  const levels = builtIn(written.id) ? levelsOf(written) : [];
  const wod: Wod = levels.length > 1 ? wodAt(written, picked) : (part.wod ?? written);
  const level = levelOf(wod);
  const best = attempts && bestAttempt(wod, attempts);
  return (
    <>
      <div className="rounded-2xl bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-2xl font-bold">{written.name}</p>
            <p className="font-medium text-accent">{wodFormatLine(wod)}</p>
          </div>
          <button onClick={() => setChoosing(true)} className="shrink-0 rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-accent active:bg-border">Change</button>
        </div>
        {levels.length > 1 && <div className="mt-3"><Segments<WodLevel> label="Level" options={levels.map((l) => [l, LEVEL_LABEL[l]] as const)} value={level && !levels.includes(level) ? "rx" : level} onPick={(l) => void wodLevel.set(l)} /></div>}
        <ul className="mt-3 border-t border-border pt-2">{wod.moves.map((m, i) => <li key={i} className="flex py-1.5"><MoveText wod={wod} move={m} /></li>)}</ul>
        {best && <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold tabular-nums"><span className="text-amber-500"><TrophyIcon size={14} /></span>To beat: {formatWodResult(best.wod, best.result)}</p>}
      </div>
      <div className="mt-3">
        <Button onClick={() => { unlockAudio(); void startSessionWod(db, workout, wod, dailyWod(today).id === wod.id ? today : null, GET_READY); }}>Start {written.name}</Button>
        {children}
      </div>
      {choosing && <WodPicker userId={workout.userId} value={part.wod ?? null} onPick={(w) => void patchPart(db, workout.id, part.id, { wod: w, name: w?.name ?? "WOD of the day" })} onClose={() => setChoosing(false)} />}
    </>
  );
}

function WodDone({ workout, next, nextName }: { workout: Workout; next: (() => void) | null; nextName?: string }) {
  const wod = workout.wod!;
  return (
    <>
      <div className="rounded-2xl bg-surface p-4">
        <p className="text-sm text-muted">{[wodFormatLine(wod), versionLine(wod)].filter(Boolean).join(" · ")}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums">{formatWodResult(wod, wod.result!)}</p>
        <ul className="mt-3 border-t border-border pt-2">{wod.moves.map((m, i) => <li key={i} className="flex py-1"><MoveText wod={wod} move={m} /></li>)}</ul>
      </div>
      {next && <Button className="mt-3" onClick={next}>Next: {nextName}</Button>}
    </>
  );
}

