import { formatKg, newSetRow, newWorkoutExerciseRow, newWorkoutRow, type Meet, type MeetLift, type MeetTry } from "@liftlog/shared";
import { useState } from "react";
import { attemptsFor, bestTry, liftsOf, liftUp, lowestNext, meetTotal, MIN_JUMP, nextAttempt, type Strength } from "../data/block-plan";
import { db } from "../data/db";
import { loadable } from "../data/heavy-plan";
import { LIFT_NAME, LIFT_SLUG } from "../data/powerlifting";
import { requestSync } from "../data/sync";
import { ChevronRight } from "../icons";
import { Sheet } from "../sheet";
import { Button } from "../ui";
import { Segments } from "../wod/parts";
import { useStrength } from "./LiftWay";

const kg = (n: number) => formatKg(n);
/** Without any heavy sets logged, something to change from. */
const START: Record<MeetLift, number> = { squat: 60, bench: 40, deadlift: 80 };
const planFor = (meet: Meet, lift: MeetLift, s: Strength) => attemptsFor(s[lift].max ?? START[lift], meet.first, meet.openers?.[lift]);

function Stepper({ value, min, onChange, label }: { value: number; min: number; onChange: (v: number) => void; label: string }) {
  const b = "flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-2 text-2xl font-bold active:bg-border disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
      <button aria-label="2.5 kg less" disabled={value - MIN_JUMP < min} onClick={() => onChange(value - MIN_JUMP)} className={b}>−</button>
      <p aria-live="polite" className="text-5xl font-bold tabular-nums">{kg(value)}<span className="ml-1 text-xl text-muted">kg</span></p>
      <button aria-label="2.5 kg more" onClick={() => onChange(value + MIN_JUMP)} className={b}>+</button>
    </div>
  );
}

/** Before the day: three weights for each lift, from how strong they are now. */
export function Attempts({ meet, userId, onChange }: { meet: Meet; userId: string; onChange: (m: Meet) => Promise<void> }) {
  const strength = useStrength(userId);
  const [open, setOpen] = useState<MeetLift | null>(null);
  if (!strength) return null;
  const lifts = liftsOf(meet);
  const known = lifts.filter((l) => strength[l].max || meet.openers?.[l]);
  const total = lifts.reduce((n, l) => n + planFor(meet, l, strength)[2], 0);
  const opener = open && planFor(meet, open, strength)[0];
  const setOpener = (lift: MeetLift, v: number | undefined) => {
    const openers = { ...meet.openers };
    if (v === undefined) delete openers[lift];
    else openers[lift] = v;
    void onChange({ ...meet, openers });
  };
  return (
    <section aria-label="Your attempts" className="rounded-2xl bg-surface p-4">
      <h2 className="font-semibold">Your attempts, as strong as you are now</h2>
      <p className="mt-0.5 text-sm text-muted">They go up as you do. Tap a lift to change the opener.</p>
      <div className="mt-3 grid grid-cols-[1fr_repeat(3,3.6rem)_1rem] gap-x-1 px-3 text-right text-xs text-muted"><span /><span>Opener</span><span>Second</span><span>Third</span><span /></div>
      <ul className="mt-1 flex flex-col gap-2">
        {lifts.map((l) => {
          const plan = planFor(meet, l, strength), has = known.includes(l);
          return (
            <li key={l}>
              <button onClick={() => setOpen(l)} aria-label={`${LIFT_NAME[l]}: ${has ? plan.map(kg).join(", ") : "no weights yet"}`} className="grid min-h-13 w-full grid-cols-[1fr_repeat(3,3.6rem)_1rem] items-center gap-x-1 rounded-xl bg-surface-2 px-3 py-2 text-right active:bg-border">
                <span className="text-left font-semibold">{LIFT_NAME[l]}</span>
                {plan.map((v, i) => <span key={i} className={`text-lg tabular-nums ${i === 2 ? "font-bold" : "font-medium"}`}>{has ? kg(v) : "–"}</span>)}
                <span className="flex justify-end text-muted"><ChevronRight /></span>
              </button>
            </li>
          );
        })}
      </ul>
      {known.length < lifts.length ? <p className="mt-3 text-sm text-muted">Log a heavy set of {known.length ? "the rest" : "each lift"} and the weights show up here.</p> : lifts.length > 1 && <p className="mt-3 flex items-baseline justify-between"><span className="text-muted">Total if all go up</span><span className="text-xl font-bold tabular-nums">{kg(total)} kg</span></p>}
      {open && opener && (
        <Sheet label={`${LIFT_NAME[open]} opener`} title={`${LIFT_NAME[open]} opener`} onClose={() => setOpen(null)}>
          <Stepper label="Opener" value={opener} min={20} onChange={(v) => setOpener(open, v)} />
          <p aria-live="polite" className="mt-3 text-center text-muted tabular-nums">then {planFor(meet, open, strength).slice(1).map((v) => `${kg(v)} kg`).join(" and ")}</p>
          <p className="mt-4 text-sm text-muted">Pick a weight you could do for three reps, also on a bad day. A good opener puts you in the meet, and the third is where you go for it.</p>
          <Button className="mt-4" onClick={() => setOpen(null)}>Done</Button>
          {meet.openers?.[open] !== undefined && <Button variant="ghost" className="mt-1" onClick={() => setOpener(open, undefined)}>Use the suggestion</Button>}
        </Sheet>
      )}
    </section>
  );
}

export function Tried({ name, tries, best, next, now = false }: { name: string; tries: readonly MeetTry[]; best: number | null; next?: readonly (number | null)[]; now?: boolean }) {
  return (
    <div role="group" aria-label={`${name}, ${best ? `best ${kg(best)} kg` : "nothing yet"}`} className={`grid grid-cols-[1fr_repeat(3,3.9rem)] items-center gap-1.5 rounded-xl px-3 py-2 ${now ? "bg-accent/10 ring-1 ring-inset ring-accent/40" : "bg-surface-2"}`}>
      <span className="text-left text-sm font-semibold">{name}</span>
      {[0, 1, 2].map((i) => {
        const t = tries[i];
        return <span key={i} className={`rounded-lg py-1.5 text-center font-semibold tabular-nums ${t ? (t.good ? "bg-good/15 text-good" : "text-muted line-through") : "text-muted"}`}>{t ? kg(t.kg) : next?.[i] ? kg(next[i]!) : "–"}</span>;
      })}
    </div>
  );
}

const WARM = [[0.4, 5], [0.55, 3], [0.7, 2], [0.82, 1], [0.92, 1]] as const;

/** On the day: one attempt at a time, and the weight to hand in next. */
export function MeetDay({ meet, userId, today, onChange }: { meet: Meet; userId: string; today: string; onChange: (m: Meet) => Promise<void> }) {
  const strength = useStrength(userId);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (!strength) return null;
  const lifts = liftsOf(meet);
  const lift = liftUp(meet);
  const save = (l: MeetLift, tries: MeetTry[]) => { setPicked(null); return onChange({ ...meet, tries: { ...meet.tries, [l]: tries } }); };
  const total = lifts.reduce((n, l) => n + (bestTry(meet.tries?.[l]) ?? 0), 0);
  const lastLift = [...lifts].reverse().find((l) => meet.tries?.[l]?.length);
  const board = (
    <section aria-label="Your attempts" className="rounded-2xl bg-surface p-4">
      <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">{lifts.length > 1 ? "Total so far" : "Your attempts"}</h2><p className="text-2xl font-bold tabular-nums">{total ? `${kg(total)} kg` : "–"}</p></div>
      <div className="flex flex-col gap-2">{lifts.map((l) => <Tried key={l} name={l === "bench" ? "Bench" : LIFT_NAME[l]} tries={meet.tries?.[l] ?? []} best={bestTry(meet.tries?.[l])} next={meet.tries?.[l]?.length ? undefined : planFor(meet, l, strength)} now={l === lift} />)}</div>
      {lastLift && <button onClick={() => void save(lastLift, meet.tries![lastLift]!.slice(0, -1))} className="mt-3 min-h-11 w-full text-sm font-semibold text-accent">Undo the last attempt</button>}
    </section>
  );
  const finish = async () => {
    setBusy(true);
    await logMeet(meet, userId, today);
    await onChange({ ...meet, done: true });
  };

  if (!lift)
    return (
      <>
        <section aria-label="Finished" className="rounded-2xl bg-surface p-4 text-center">
          <p className="text-xl font-bold">That was the last one</p>
          {lifts.length > 1 && meetTotal(meet) === null && <p className="mt-1 text-muted">No total this time, but every good lift counts here.</p>}
          <LastFeel meet={meet} lift={lifts.at(-1)!} onSave={save} />
          <Button className="mt-4" disabled={busy} onClick={() => void finish()}>Save the meet</Button>
        </section>
        {board}
      </>
    );

  const tries = meet.tries?.[lift] ?? [];
  const last = tries.at(-1);
  const plan = planFor(meet, lift, strength);
  const suggested = nextAttempt(plan, tries)!;
  const value = Math.max(picked ?? suggested, lowestNext(tries));
  const before = lifts[lifts.indexOf(lift) - 1];
  return (
    <>
      <section aria-label="Next attempt" className="rounded-2xl bg-surface p-4">
        <div className="flex items-baseline justify-between"><h2 className="text-xl font-bold">{LIFT_NAME[lift]}</h2><p className="text-sm text-muted">Attempt {tries.length + 1} of 3</p></div>
        {!last && before && <LastFeel meet={meet} lift={before} onSave={save} />}
        {last && (last.good ? <LastFeel meet={meet} lift={lift} onSave={save} /> : <p className="mt-2 text-muted">Take a breath. The same weight again is the safe choice, and the bar can't go down.</p>)}
        <div className="mt-4"><Stepper label="Weight on the bar" value={value} min={lowestNext(tries)} onChange={setPicked} /></div>
        <p className="mt-2 text-center text-sm text-muted">{last ? "Hand this in within a minute." : "Your opener. You can change it once, until 3 minutes before the first lift."}</p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button variant="secondary" onClick={() => void save(lift, [...tries, { kg: value, good: false }])}>No lift</Button>
          <Button onClick={() => void save(lift, [...tries, { kg: value, good: true }])}>Good lift</Button>
        </div>
      </section>
      {!last && (
        <section aria-label="Warm-up" className="rounded-2xl bg-surface p-4">
          <h2 className="font-semibold">Warm-up to {kg(value)} kg</h2>
          <ol className="mt-2 flex flex-wrap gap-2">{WARM.map(([share, reps]) => <li key={share} className="rounded-lg bg-surface-2 px-3 py-2 tabular-nums"><span className="font-semibold">{kg(loadable(value * share, null))}</span> <span className="text-sm text-muted">× {reps}</span></li>)}</ol>
        </section>
      )}
      {board}
    </>
  );
}

/** How the last good one felt decides the next weight. */
function LastFeel({ meet, lift, onSave }: { meet: Meet; lift: MeetLift; onSave: (l: MeetLift, t: MeetTry[]) => Promise<void> }) {
  const tries = meet.tries?.[lift] ?? [], last = tries.at(-1);
  if (!last?.good) return null;
  return (
    <div className="mt-3 text-left">
      <p className="mb-1.5 text-sm text-muted">{kg(last.kg)} kg, good lift! How did it feel?</p>
      <Segments label="How did it feel" options={[["easy", "Easy"], ["right", "As planned"], ["hard", "Hard"]] as const} value={last.feel ?? null} onPick={(feel) => void onSave(lift, [...tries.slice(0, -1), { ...last, feel }])} />
    </div>
  );
}

/** The good lifts as a workout on that day, so they count for records and for the next weights. */
async function logMeet(meet: Meet, userId: string, today: string): Promise<void> {
  const good = liftsOf(meet).map((l) => [l, (meet.tries?.[l] ?? []).filter((t) => t.good)] as const).filter(([, t]) => t.length);
  if (!good.length) return;
  const now = new Date();
  const end = meet.date === today ? now : new Date(`${meet.date}T15:00:00`);
  const start = new Date(Math.max(end.getTime() - 4 * 3_600_000, new Date(`${meet.date}T00:00:00`).getTime()));
  const ctx = { userId, now: now.toISOString(), newId: () => crypto.randomUUID() };
  const ids = await Promise.all(good.map(([l]) => db.exercises.filter((e) => e.slug === LIFT_SLUG[l] && !e.deletedAt).first()));
  await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets], async () => {
    const w = newWorkoutRow(ctx, { startedAt: start.toISOString(), finishedAt: end.toISOString(), notes: meet.name.trim() || "Powerlifting meet" });
    await db.workouts.add(w);
    for (const [i, [, tries]] of good.entries()) {
      if (!ids[i]) continue;
      const we = newWorkoutExerciseRow(ctx, { workoutId: w.id, exerciseId: ids[i].id, position: i });
      await db.workoutExercises.add(we);
      await db.workoutSets.bulkAdd(tries.map((t, n) => ({ ...newSetRow(ctx, we.id, n, { weightKg: t.kg, reps: 1 }), rpe: t.feel === "easy" ? 8 : t.feel === "right" ? 9 : t.feel === "hard" ? 10 : null, completedAt: end.toISOString() })));
    }
  });
  requestSync();
}
